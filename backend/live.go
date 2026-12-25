package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"slices"
	"strconv"
	"sync"

	"github.com/jackc/pgx/v5"
)

// A live arena keeps every screen in step without a queue or an open connection: a question gets its opening time
// a few seconds ahead, screens ask for the state every 2 seconds and learn that time before it comes.
const (
	liveLeadSeconds  = 4 // longer than the time between two requests of a screen
	liveGraceSeconds = 2 // for answers on their way when the time is up; the answer key waits for them
	liveCloseSeconds = 3 // left to answer when the Lecturer closes a question early
)

var (
	errNoRoom      = &apiError{409, "no_room", "Giáo viên chưa mở phòng thi."}
	errNoPlayers   = &apiError{409, "no_players", "Chưa có ai trong phòng."}
	errLive        = &apiError{409, "live", "Bài này thi trực tiếp cùng cả lớp. Hãy vào lại từ trang của bài."}
	errLiveEssay   = &apiError{409, "live_essay", "Câu tự luận cần giáo viên chấm nên không thi trực tiếp được. Hãy chọn gói câu hỏi khác."}
	errPrivateExam = &apiError{409, "exam_private", "Bài đang riêng tư nên học sinh không vào được. Hãy đổi quyền truy cập trước khi mở phòng."}
)

// phaseSQL needs live_rooms as r.
var phaseSQL = fmt.Sprintf(`(case when r.ended_at is not null then 'ended' when r.position = 0 then 'lobby'
	when now() < r.opens_at then 'ready' when now() < r.closes_at + interval '%d seconds' then 'question'
	else 'answer' end)`, liveGraceSeconds)

// phaseSecondsSQL counts down to the opening of the question, then to its closing.
const phaseSecondsSQL = `greatest(0, extract(epoch from
	case when now() < r.opens_at then r.opens_at else r.closes_at end - now()))::float8`

type rankedPlayer struct {
	Place       int     `json:"place"`
	LearnerName string  `json:"learnerName"`
	Score       float64 `json:"score"`
	Mine        bool    `json:"mine"`

	attemptID string
}

// liveState is the part of the state that both sides see.
type liveState struct {
	Phase    string         `json:"phase"` // lobby, ready, question, answer or ended
	Position int            `json:"position"`
	Total    int            `json:"total"`
	Seconds  *float64       `json:"seconds"` // null in the lobby
	Players  int            `json:"players"`
	Groups   []group        `json:"groups,omitempty"`
	Question *question      `json:"question,omitempty"`
	Ranking  []rankedPlayer `json:"ranking,omitempty"`
}

// livePhase is what every player sees in one phase of a room. It never changes once the phase is there.
type livePhase struct {
	groups   []group
	question *question // without an answer; with the key once it is closed
	ranking  []rankedPlayer
	results  map[string]liveResult // by attempt, of the closed question
}

type liveResult struct {
	answer  *answer
	outcome string
	score   float64
}

// livePhases keeps the phases in memory, so that a whole class asking at the same moment costs one load per server.
// shortcut: they are dropped all together at 100, which only makes the next request load its phase again.
type livePhases struct {
	sync.Mutex
	byKey map[string]*livePhase
}

func (s *server) livePhase(ctx context.Context, roomID, phase string, position int) (*livePhase, error) {
	key := fmt.Sprint(roomID, phase, position)
	s.live.Lock() // also while loading: the others want the same phase
	defer s.live.Unlock()
	if p := s.live.byKey[key]; p != nil {
		return p, nil
	}
	var p livePhase
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var sample string // any attempt will do, they all have the same paper
		err := tx.QueryRow(ctx, `select id::text from public.attempts where room_id = $1::uuid limit 1`, roomID).Scan(&sample)
		if err != nil {
			return err
		}
		if phase == "answer" {
			// Who did not answer in time gets a blank answer now, because only locked questions show their key.
			// The room is locked first, so that two servers do not lock the answers in a different order.
			_, err := tx.Exec(ctx, `select from public.live_rooms where id = $1::uuid for no key update`, roomID)
			if err != nil {
				return err
			}
			_, err = tx.Exec(ctx, `update public.attempt_questions aq set answer = null, score = 0, locked_at = now()
				from public.attempts a where a.room_id = $1::uuid and aq.attempt_id = a.id
				  and aq.position = $2::int and aq.locked_at is null`, roomID, position)
			if err != nil {
				return err
			}
		}
		if phase != "ended" {
			groups, questions, err := loadPaper(ctx, tx, sample, position)
			if err == nil && phase == "answer" {
				err = addAnswers(ctx, tx, sample, questions)
			}
			if err != nil {
				return err
			}
			if len(questions) != 1 {
				return fmt.Errorf("live room %s: no question %d", roomID, position)
			}
			q := &questions[0]
			q.Answer, q.SecondsLeft = nil, nil // of the sample, see also liveState.Seconds
			if q.QuestionResult != nil {
				q.Outcome, q.Score = "blank", 0
			}
			p.groups, p.question = groups, q
		}
		if phase == "question" {
			return nil
		}
		if p.ranking, err = loadRanking(ctx, tx, roomID, position); err != nil || phase == "ended" {
			return err
		}
		rows, _ := tx.Query(ctx, `select a.id::text, aq.answer, `+outcomeSQL+`, (aq.score * `+shownPointsSQL+`)::float8
			from public.attempts a join public.attempt_questions aq on aq.attempt_id = a.id
			where a.room_id = $1::uuid and aq.position = $2::int`, roomID, position)
		p.results = map[string]liveResult{}
		for rows.Next() {
			var id string
			var r liveResult
			if err := rows.Scan(&id, &r.answer, &r.outcome, &r.score); err != nil {
				return err
			}
			p.results[id] = r
		}
		return rows.Err()
	})
	if err != nil {
		return nil, err
	}
	if s.live.byKey == nil || len(s.live.byKey) >= 100 {
		s.live.byKey = map[string]*livePhase{}
	}
	s.live.byKey[key] = &p
	return &p, nil
}

// fill copies the phase into the state, with the first players of the ranking and the one of attemptID.
func (l *liveState) fill(p *livePhase, limit int, attemptID string) {
	l.Groups, l.Question = p.groups, p.question
	for i, player := range p.ranking {
		player.Mine = player.attemptID == attemptID
		if i < limit || player.Mine {
			l.Ranking = append(l.Ranking, player)
		}
	}
	if r, ok := p.results[attemptID]; ok {
		q := *p.question
		own := *q.QuestionResult
		own.Outcome, own.Score = r.outcome, r.score
		q.Answer, q.QuestionResult = r.answer, &own
		l.Question = &q
	}
}

// loadRanking adds up the closed questions, or takes the final score of a submitted attempt.
// least ignores null, so a question without an answer took all of its time.
func loadRanking(ctx context.Context, db querier, roomID string, closed int) ([]rankedPlayer, error) {
	rows, _ := db.Query(ctx, `
		with totals as (
		  select a.id, a.learner_name,
		         coalesce(a.score, round(coalesce(sum(aq.score) filter (where aq.position <= $2::int), 0)
		           / sum(aq.points) * a.max_score, 2)) as score,
		         coalesce(a.duration_seconds, sum(least(a.question_seconds, extract(epoch from aq.locked_at - aq.opened_at)))
		           filter (where aq.position <= $2::int and aq.opened_at is not null), 0)::int as seconds
		  from public.attempts a join public.attempt_questions aq on aq.attempt_id = a.id
		  where a.room_id = $1::uuid group by a.id
		), ranked as (
		  select *, rank() over (order by score desc, seconds) as place,
		         row_number() over (order by score desc, seconds, learner_name, id) as n from totals
		)
		select id::text, place, learner_name, score::float8 from ranked order by n`, roomID, closed)
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (p rankedPlayer, err error) {
		err = row.Scan(&p.attemptID, &p.Place, &p.LearnerName, &p.Score)
		return p, err
	})
}

///////// Learner /////////

// joinRoom gives a new attempt the paper of the room. The first one to come in draws it.
func joinRoom(ctx context.Context, tx pgx.Tx, exam examInfo, attemptID string) (drawn bool, err error) {
	var roomID string
	// The lock makes people come in one by one, and never while the Lecturer opens a question.
	err = tx.QueryRow(ctx, `select id::text from public.live_rooms
		where exam_id = $1::uuid and ended_at is null for no key update`, exam.id).Scan(&roomID)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, errNoRoom
	}
	if err != nil {
		return false, err
	}
	var other string
	err = tx.QueryRow(ctx, `select id::text from public.attempts where room_id = $1::uuid limit 1`, roomID).Scan(&other)
	first := errors.Is(err, pgx.ErrNoRows)
	if err != nil && !first {
		return false, err
	}
	_, err = tx.Exec(ctx, `
		update public.attempts a set room_id = r.id, question_seconds = r.question_seconds,
		  max_score = coalesce((select max_score from public.attempts where id = $3::uuid), a.max_score)
		from public.live_rooms r where a.id = $1::uuid and r.id = $2::uuid`, attemptID, roomID, nullable(other))
	if err != nil || first {
		return false, err
	}
	_, err = tx.Exec(ctx, `
		insert into public.attempt_questions
		  (attempt_id, position, question_id, group_id, option_order, points, penalty, thpt_scale, opened_at)
		select $1::uuid, aq.position, aq.question_id, aq.group_id, aq.option_order, aq.points, aq.penalty, aq.thpt_scale,
		       case when aq.position = r.position then r.opens_at end
		from public.attempt_questions aq, public.live_rooms r
		where aq.attempt_id = $2::uuid and r.id = $3::uuid`, attemptID, other, roomID)
	return true, err
}

func nullable(text string) *string {
	if text == "" {
		return nil
	}
	return &text
}

type playerState struct {
	liveState
	Version     string `json:"version"` // send it back as ?seen= to leave out what did not change
	Locked      bool   `json:"locked"`
	Title       string `json:"title,omitempty"`
	LearnerName string `json:"learnerName,omitempty"`
}

// getLive runs every 2 seconds for every learner in the room, so an unchanged phase costs one query.
func (s *server) getLive(_ http.ResponseWriter, r *http.Request) (any, error) {
	var state playerState
	var id, roomID, title, name string
	ctx := r.Context()
	guestID, session := attemptKeys(r)
	err := s.db.QueryRow(ctx, `
		select a.id::text, r.id::text, e.title, a.learner_name,
		       case when a.submitted_at is not null then 'ended' else `+phaseSQL+` end, r.position, `+phaseSecondsSQL+`,
		       (select count(*) from public.attempt_questions where attempt_id = a.id),
		       (select count(*) from public.attempts where room_id = r.id),
		       exists (select 1 from public.attempt_questions
		               where attempt_id = a.id and position = r.position and locked_at is not null)
		from public.attempts a
		join public.live_rooms r on r.id = a.room_id
		join public.exams e on e.id = a.exam_id
		where a.id = (`+findAttemptSQL+`)`, examCode(r), guestID, session).Scan(&id, &roomID, &title, &name,
		&state.Phase, &state.Position, &state.Seconds, &state.Total, &state.Players, &state.Locked)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNoAttempt
	}
	if err != nil {
		return nil, err
	}
	state.Version = state.Phase + strconv.Itoa(state.Position)
	if r.URL.Query().Get("seen") == state.Version {
		return state, nil
	}
	state.Title, state.LearnerName = title, name
	if state.Phase == "lobby" || state.Phase == "ready" {
		return state, nil
	}
	p, err := s.livePhase(ctx, roomID, state.Phase, state.Position)
	if err != nil {
		return nil, err
	}
	state.fill(p, 5, id)
	return state, nil
}

// answerLive locks an answer to the open question. It does not tell whether the answer is right.
func (s *server) answerLive(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct {
		Position int
		Answer   *answer
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	final, ok := cleanAnswer(body.Answer)
	if !ok || final == nil {
		return nil, errInvalidRequest
	}
	answerJSON, err := json.Marshal(final)
	if err != nil {
		return nil, err
	}
	var saved bool
	ctx := r.Context()
	err = s.withAttempt(r, func(tx pgx.Tx, a *attempt) error {
		if a.submittedAt != nil {
			return errSubmitted
		}
		// The conditions of phase "question", so that nobody can answer after the key is shown.
		tag, err := tx.Exec(ctx, `
			update public.attempt_questions aq set answer = $3::jsonb, locked_at = now()
			from public.live_rooms r
			where aq.attempt_id = $1::uuid and aq.position = $2::int and aq.locked_at is null
			  and r.id = $4::uuid and r.position = aq.position and `+phaseSQL+` = 'question'`,
			a.id, body.Position, string(answerJSON), a.roomID)
		if err != nil {
			return err
		}
		if saved = tag.RowsAffected() == 1; saved {
			_, _, err = scoreAnswers(ctx, tx, a.id, body.Position)
			return err
		}
		// Sent twice, in case the first response got lost.
		return tx.QueryRow(ctx, `select exists (select 1 from public.attempt_questions
			where attempt_id = $1::uuid and position = $2::int and answer is not null and locked_at is not null)`,
			a.id, body.Position).Scan(&saved)
	})
	return map[string]bool{"saved": saved}, err
}

///////// Lecturer /////////

func (s *server) openRoom(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		id, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		var code string
		if err := tx.QueryRow(ctx, `select code from public.exams where id = $1::uuid`, id).Scan(&code); err != nil {
			return err
		}
		exam, err := findExam(ctx, tx, code)
		switch {
		case err != nil:
			return err
		case !exam.Live:
			return errInvalidRequest
		case slices.Contains(exam.QuestionTypes, "essay"):
			return errLiveEssay
		case exam.access == "private":
			return errPrivateExam
		case exam.State == "not_open":
			return errNotOpen
		case exam.State == "closed":
			return errClosed
		}
		_, err = tx.Exec(ctx, `insert into public.live_rooms (exam_id, question_seconds) values ($1::uuid, $2::int)
			on conflict (exam_id) where ended_at is null do nothing`, id, exam.QuestionSeconds)
		return err
	})
	return struct{}{}, err
}

type hostState struct {
	liveState
	Answered int      `json:"answered"`
	Scored   int      `json:"scored"`          // players with points on the closed question
	Names    []string `json:"names,omitempty"` // in the lobby
}

// getRoom returns the newest room of the exam, or null.
func (s *server) getRoom(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	id := r.PathValue("exam")
	if !uuidPattern.MatchString(id) {
		return nil, errExamNotFound
	}
	var response struct {
		Title string     `json:"title"`
		Code  string     `json:"code"`
		Live  bool       `json:"live"`
		Room  *hostState `json:"room"`
	}
	ctx := r.Context()
	err = s.db.QueryRow(ctx, `select title, code, live from public.exams where id = $1::uuid and owner_id = $2::uuid`,
		id, owner.ID).Scan(&response.Title, &response.Code, &response.Live)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errExamNotFound
	}
	if err != nil {
		return nil, err
	}
	var state hostState
	var roomID string
	err = s.db.QueryRow(ctx, `
		select r.id::text, `+phaseSQL+`, r.position, `+phaseSecondsSQL+`,
		       coalesce((select count(*) from public.attempt_questions
		                 where attempt_id = (select id from public.attempts where room_id = r.id limit 1)), 0),
		       (select count(*) from public.attempts where room_id = r.id), answers.locked, answers.scored
		from public.live_rooms r
		cross join lateral (
		  select count(aq.answer) filter (where aq.locked_at is not null) as locked,
		         count(*) filter (where aq.score > 0) as scored
		  from public.attempts a join public.attempt_questions aq on aq.attempt_id = a.id and aq.position = r.position
		  where a.room_id = r.id) answers
		where r.exam_id = $1::uuid order by r.created_at desc limit 1`, id).Scan(&roomID, &state.Phase,
		&state.Position, &state.Seconds, &state.Total, &state.Players, &state.Answered, &state.Scored)
	if errors.Is(err, pgx.ErrNoRows) {
		return response, nil
	}
	if err != nil {
		return nil, err
	}
	response.Room = &state
	if state.Phase == "question" {
		state.Scored = 0 // the screen may be on a projector
	}
	if state.Phase == "lobby" {
		rows, _ := s.db.Query(ctx, `select learner_name from public.attempts where room_id = $1::uuid
			order by started_at, id`, roomID)
		state.Names, err = pgx.CollectRows(rows, pgx.RowTo[string])
		return response, err
	}
	if state.Phase == "ready" || state.Players == 0 { // the Lecturer can delete attempts
		return response, nil
	}
	p, err := s.livePhase(ctx, roomID, state.Phase, state.Position)
	if err != nil {
		return nil, err
	}
	state.fill(p, 10, "")
	return response, nil
}

// withRoom locks the open room of an exam of this Lecturer.
func (s *server) withRoom(r *http.Request, handle func(tx pgx.Tx, roomID, phase string, position int) error) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	err = pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		examID, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		var roomID, phase string
		var position int
		err = tx.QueryRow(r.Context(), `select r.id::text, `+phaseSQL+`, r.position from public.live_rooms r
			where r.exam_id = $1::uuid and r.ended_at is null for no key update`, examID).Scan(&roomID, &phase, &position)
		if errors.Is(err, pgx.ErrNoRows) {
			return errNoRoom
		}
		if err != nil {
			return err
		}
		return handle(tx, roomID, phase, position)
	})
	return struct{}{}, err
}

// nextLive opens the question after body.Position, the one the Lecturer sees, so a second click changes nothing.
func (s *server) nextLive(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ Position int }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	ctx := r.Context()
	return s.withRoom(r, func(tx pgx.Tx, roomID, phase string, position int) error {
		if position == body.Position+1 {
			return nil
		}
		if position != body.Position || phase != "lobby" && phase != "answer" {
			return errInvalidRequest
		}
		var total int
		var state string
		err := tx.QueryRow(ctx, `select `+examStateSQL+`, coalesce((select count(*) from public.attempt_questions
			  where attempt_id = (select id from public.attempts where room_id = r.id limit 1)), 0)
			from public.live_rooms r join public.exams e on e.id = r.exam_id where r.id = $1::uuid`, roomID).Scan(&state, &total)
		switch {
		case err != nil:
			return err
		case state != "open":
			return errClosed
		case total == 0:
			return errNoPlayers
		case position >= total:
			return errInvalidRequest
		}
		_, err = tx.Exec(ctx, `update public.live_rooms set position = position + 1,
			opens_at = now() + make_interval(secs => $2::int),
			closes_at = now() + make_interval(secs => $2::int + question_seconds) where id = $1::uuid`, roomID, liveLeadSeconds)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `update public.attempt_questions aq set opened_at = r.opens_at
			from public.attempts a join public.live_rooms r on r.id = a.room_id
			where r.id = $1::uuid and a.submitted_at is null and aq.attempt_id = a.id and aq.position = r.position`, roomID)
		return err
	})
}

// closeLive ends the open question early. If somebody has not answered yet, a few seconds are left.
func (s *server) closeLive(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ Position int }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	return s.withRoom(r, func(tx pgx.Tx, roomID, phase string, position int) error {
		if position != body.Position || phase != "question" {
			return nil // closed already
		}
		_, err := tx.Exec(r.Context(), `update public.live_rooms r set closes_at = least(closes_at, now() + make_interval(secs =>
			case when exists (select 1 from public.attempts a join public.attempt_questions aq on aq.attempt_id = a.id
			  where a.room_id = r.id and a.submitted_at is null and aq.position = r.position and aq.locked_at is null)
			then $2::int else -$3::int end)) where r.id = $1::uuid`, roomID, liveCloseSeconds, liveGraceSeconds)
		return err
	})
}

func (s *server) endLive(_ http.ResponseWriter, r *http.Request) (any, error) {
	return s.withRoom(r, func(tx pgx.Tx, roomID, _ string, _ int) error { return endRoom(r.Context(), tx, roomID) })
}

// endRoom submits the attempts of a room.
// shortcut: one by one, 200 people take some seconds, score them in one query if rooms get larger. If no question was opened, nobody has used up their attempt.
func endRoom(ctx context.Context, tx pgx.Tx, roomID string) error {
	var started bool
	err := tx.QueryRow(ctx, `update public.live_rooms set ended_at = now() where id = $1::uuid returning position > 0`,
		roomID).Scan(&started)
	if err != nil {
		return err
	}
	if !started {
		_, err := tx.Exec(ctx, `update public.joinkeys set used_at = null, attempt_id = null
			where attempt_id in (select id from public.attempts where room_id = $1::uuid)`, roomID)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `delete from public.live_rooms where id = $1::uuid`, roomID)
		return err
	}
	rows, _ := tx.Query(ctx, `select id::text from public.attempts
		where room_id = $1::uuid and submitted_at is null order by id`, roomID)
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	for _, id := range ids {
		a, err := loadAttempt(ctx, tx, id)
		if errors.Is(err, errNoAttempt) {
			continue
		}
		if err != nil {
			return err
		}
		if a.submittedAt == nil {
			if err := finish(ctx, tx, a); err != nil {
				return err
			}
		}
	}
	return nil
}

// endStaleRooms ends the rooms a Lecturer left open, so that the learners get their results.
func (s *server) endStaleRooms(ctx context.Context) error {
	rows, _ := s.db.Query(ctx, `select id::text from public.live_rooms
		where ended_at is null and greatest(created_at, closes_at) < now() - interval '6 hours' limit 50`)
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	for _, id := range ids {
		err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
			err := tx.QueryRow(ctx, `select id::text from public.live_rooms
				where id = $1::uuid and ended_at is null for no key update`, id).Scan(&id)
			if errors.Is(err, pgx.ErrNoRows) {
				return nil
			}
			if err != nil {
				return err
			}
			return endRoom(ctx, tx, id)
		})
		if err != nil {
			log.Printf("end room %s: %v", id, err) // the other rooms still have to end
		}
	}
	return ctx.Err()
}
