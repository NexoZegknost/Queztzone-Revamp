package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	mathrand "math/rand/v2"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

type querier interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
	Query(context.Context, string, ...any) (pgx.Rows, error)
	QueryRow(context.Context, string, ...any) pgx.Row
}

// attempt is a row of public.attempts, locked for the current transaction.
type attempt struct {
	id, examID, learnerName string
	resumeCode              *string
	startedAt               time.Time
	submittedAt             *time.Time
	durationSeconds         *int
	score                   *float64
	maxScore                float64
	clientID, deviceID      *string
	active                  bool // a page sent something in the last 60 seconds
	deviceConflicts         int
	revision                int64
	highlights              json.RawMessage
	deadline                *time.Time
	expired                 bool
	secondsElapsed          int
	secondsLeft             *int
}

func (a *attempt) usedByOther(deviceID string) bool {
	return a.submittedAt == nil && a.active && a.deviceID != nil && *a.deviceID != strings.ToLower(deviceID)
}

// deadlineSQL needs attempts as a and exams as e. It is null when the attempt has no time limit.
const deadlineSQL = `(least(a.started_at + make_interval(mins => e.time_limit_minutes), e.closes_at)
	+ make_interval(mins => a.extra_minutes))`

const secondsLeftSQL = `(case when ` + deadlineSQL + ` > now()
	then floor(extract(epoch from ` + deadlineSQL + ` - now()))
	when ` + deadlineSQL + ` is not null then 0 end)::int`

// Answers may arrive 10 seconds late because of the network.
const expiredSQL = `coalesce(now() >= ` + deadlineSQL + ` + interval '10 seconds', false)`

// findAttempt returns the attempt this browser may open: the guest attempt in its cookie, or one of the signed-in
// account. An unsubmitted attempt comes first, then the guest one while unsubmitted, then the newest.
// A path with an attempt id opens that one, and only for its account.
func (s *server) findAttempt(r *http.Request) (id string, err error) {
	if id := r.PathValue("attempt"); id != "" {
		return s.findPastAttempt(r, id)
	}
	var guestID *string
	if cookie, err := r.Cookie("attempt"); err == nil && uuidPattern.MatchString(cookie.Value) {
		guestID = &cookie.Value
	}
	session := sessionHash(r)
	if guestID == nil && session == nil {
		return "", errNoAttempt
	}
	err = s.db.QueryRow(r.Context(), `
		select a.id::text from public.attempts a join public.exams e on e.id = a.exam_id
		where e.code = $1 and a.mode = 'exam'
		  and (a.id = $2::uuid and a.learner_id is null
		    or a.learner_id = (select user_id from public.sessions where token_hash = $3 and expires_at > now()))
		order by a.submitted_at is null desc, a.submitted_at is null and a.learner_id is null desc, a.started_at desc
		limit 1`, examCode(r), guestID, session).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errNoAttempt
	}
	return id, err
}

// attemptsUsed does not count practice on the wrong answers of an earlier attempt.
func attemptsUsed(ctx context.Context, db querier, examID, userID string) (used, unsubmitted int, err error) {
	err = db.QueryRow(ctx, `select count(*), count(*) filter (where submitted_at is null) from public.attempts
		where exam_id = $1::uuid and learner_id = $2::uuid and retry_of is null`, examID, userID).Scan(&used, &unsubmitted)
	return used, unsubmitted, err
}

func (s *server) setAttemptCookie(w http.ResponseWriter, code, attemptID string) {
	s.setCookie(w, "attempt", attemptID, "/api/exams/"+code, 180*24*3600)
}

// loadAttempt does not check who is asking, see findAttempt.
func loadAttempt(ctx context.Context, tx pgx.Tx, id string) (*attempt, error) {
	var a attempt
	err := tx.QueryRow(ctx, `
		select a.id::text, a.exam_id::text, a.learner_name, a.resume_code, a.started_at, a.submitted_at,
		       a.duration_seconds, a.score::float8, a.max_score::float8, a.client_id::text, a.device_id::text,
		       coalesce(a.last_seen_at > now() - interval '60 seconds', false),
		       a.device_conflicts, a.revision, a.highlights, `+deadlineSQL+`, `+expiredSQL+`,
		       floor(extract(epoch from now() - a.started_at))::int, `+secondsLeftSQL+`
		from public.attempts a join public.exams e on e.id = a.exam_id
		where a.id = $1::uuid
		for update of a`, id).Scan(
		&a.id, &a.examID, &a.learnerName, &a.resumeCode, &a.startedAt, &a.submittedAt,
		&a.durationSeconds, &a.score, &a.maxScore, &a.clientID, &a.deviceID,
		&a.active, &a.deviceConflicts, &a.revision, &a.highlights, &a.deadline, &a.expired,
		&a.secondsElapsed, &a.secondsLeft)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNoAttempt
	}
	return &a, err
}

// withAttempt locks the attempt of this browser, submits it if its time is up, then runs handle.
// Work done before handle returns an apiError is kept.
func (s *server) withAttempt(r *http.Request, handle func(pgx.Tx, *attempt) error) error {
	id, err := s.findAttempt(r)
	if err != nil {
		return err
	}
	var shown *apiError
	err = pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		a, err := loadAttempt(r.Context(), tx, id)
		if err != nil {
			return err
		}
		if a.submittedAt == nil && a.expired {
			if err := finish(r.Context(), tx, a); err != nil {
				return err
			}
		}
		err = handle(tx, a)
		if errors.As(err, &shown) {
			return nil
		}
		return err
	})
	if err == nil && shown != nil {
		return shown
	}
	return err
}

// finish scores the saved answers and submits the attempt.
func finish(ctx context.Context, tx pgx.Tx, a *attempt) error {
	rows, _ := tx.Query(ctx, `
		select aq.position, q.type, q.content, k.answer, aq.answer, aq.points::float8, aq.penalty::float8, aq.thpt_scale
		from public.attempt_questions aq
		join public.questions q on q.id = aq.question_id
		left join public.question_keys k on k.question_id = q.id
		where aq.attempt_id = $1::uuid`, a.id)
	type scored struct {
		Position int     `json:"position"`
		Score    float64 `json:"score"`
	}
	var earned, possible float64
	scores, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (scored, error) {
		var position int
		var q answeredQuestion
		err := row.Scan(&position, &q.kind, &q.content, &q.key, &q.answer, &q.points, &q.penalty, &q.thptScale)
		if err != nil {
			return scored{}, err
		}
		score, err := q.score()
		earned += score
		possible += q.points
		return scored{position, score}, err
	})
	if err != nil {
		return err
	}
	if possible == 0 {
		return fmt.Errorf("attempt %s has no questions", a.id)
	}
	scoresJSON, err := json.Marshal(scores)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		update public.attempt_questions aq set score = s.score
		from jsonb_to_recordset($2::jsonb) as s (position integer, score numeric)
		where aq.attempt_id = $1::uuid and aq.position = s.position`, a.id, string(scoresJSON))
	if err != nil {
		return err
	}
	// least ignores null, so an attempt without a deadline ends now.
	return tx.QueryRow(ctx, `
		update public.attempts a
		set submitted_at = now(), score = $2::float8::numeric, last_seen_at = null,
		    duration_seconds = greatest(0, floor(extract(epoch from least(now(), `+deadlineSQL+`) - a.started_at)))
		from public.exams e
		where a.id = $1::uuid and e.id = a.exam_id
		returning a.submitted_at, a.score::float8, a.duration_seconds`,
		a.id, totalScore(earned, possible, a.maxScore)).Scan(&a.submittedAt, &a.score, &a.durationSeconds)
}

///////// Start /////////

type drawnQuestion struct {
	id, unitID, kind string
	groupID          *string
	level            int
	content          questionContent
}

// drawSQL draws one part of a package. The pool follows the same rules as in examSQL.
// A split part skips units with a question the learner already got in this test, in any of its versions.
const drawSQL = `
with drawn as (
  select unit_id, min(number) as first_number
  from (
    select q.number, q.type, q.status, q.group_id is not null as grouped, coalesce(q.group_id, q.id) as unit_id
    from public.questions q
    left join public.question_groups g on g.id = q.group_id
    where q.bank_id = $1::uuid and q.status <> 'archived'
      and ($2::uuid is null or coalesce(g.chapter_id, q.chapter_id) = $2::uuid)
      and ($3::int is null or (case when g.id is null then q.level else g.level end) = $3::int)
  ) pool
  group by unit_id, grouped
  having bool_and(status = 'active')
    and ($4::text is null or bool_and(type = $4::text))
    and ($5::int is null or case when grouped then count(*) = $6::int else $6::int is null end)
    and ($7::text <> 'split' or not bool_or(number in (
      select seen.number
      from public.attempts a
      join public.attempt_questions aq on aq.attempt_id = a.id
      join public.questions seen on seen.id = aq.question_id
      where a.exam_id = $8::uuid and a.learner_id = $9::uuid)))
  order by random()
  limit $5::int
)
select q.id::text, d.unit_id::text, q.group_id::text, coalesce(q.level, 1), q.type, q.content
from drawn d
join public.questions q on coalesce(q.group_id, q.id) = d.unit_id and q.status = 'active'
order by d.first_number, d.unit_id, q.group_position
for key share of q -- so that a Lecturer cannot edit or delete the question before this attempt is stored`

type newQuestion struct {
	Position    int      `json:"position"`
	QuestionID  string   `json:"question_id"`
	GroupID     *string  `json:"group_id"`
	OptionOrder []string `json:"option_order"`
	Points      float64  `json:"points"`
	Penalty     float64  `json:"penalty"`
	ThptScale   bool     `json:"thpt_scale"`
}

func drawPaper(ctx context.Context, tx pgx.Tx, exam examInfo, learnerID *string) ([]newQuestion, error) {
	type part struct {
		chapterID, kind             *string
		level, groupSize, drawCount *int
		points                      float64
		draw                        string
	}
	rows, _ := tx.Query(ctx, `select chapter_id::text, type, level, group_size, draw_count, points::float8, draw
		from public.package_parts where package_id = $1::uuid order by position`, exam.packageID)
	parts, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (p part, err error) {
		err = row.Scan(&p.chapterID, &p.kind, &p.level, &p.groupSize, &p.drawCount, &p.points, &p.draw)
		return p, err
	})
	if err != nil {
		return nil, err
	}

	var units [][]newQuestion // a single question or a whole group
	for _, p := range parts {
		rows, _ := tx.Query(ctx, drawSQL, exam.bankID, p.chapterID, p.level, p.kind, p.drawCount, p.groupSize,
			p.draw, exam.id, learnerID)
		drawn, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (q drawnQuestion, err error) {
			err = row.Scan(&q.id, &q.unitID, &q.groupID, &q.level, &q.kind, &q.content)
			return q, err
		})
		if err != nil {
			return nil, err
		}
		count, lastUnit := 0, ""
		for _, q := range drawn {
			items := q.content.Options
			if q.kind == "true_false" {
				items = q.content.Statements
			}
			if len(items) == 0 && q.kind != "numeric" {
				return nil, fmt.Errorf("question %s cannot be used: type %q", q.id, q.kind)
			}
			points := p.points
			if exam.multiplyByLevel {
				points *= float64(q.level)
			}
			question := newQuestion{QuestionID: q.id, GroupID: q.groupID, Points: points,
				ThptScale: q.kind == "true_false" && exam.TrueFalseScale == "thpt_2025" && len(items) == 4}
			if exam.shuffleOptions && !q.content.FixedOrder {
				for _, o := range items {
					question.OptionOrder = append(question.OptionOrder, o.ID)
				}
				mathrand.Shuffle(len(question.OptionOrder), func(i, j int) {
					question.OptionOrder[i], question.OptionOrder[j] = question.OptionOrder[j], question.OptionOrder[i]
				})
			}
			if exam.PenalizeWrong && q.kind == "multiple_choice" {
				question.Penalty = 1 / float64(len(items)) // a share of the points, see insertPaper
				if exam.PenaltyRate != nil {
					question.Penalty = *exam.PenaltyRate
				}
			}
			if q.unitID != lastUnit {
				units, count, lastUnit = append(units, nil), count+1, q.unitID
			}
			units[len(units)-1] = append(units[len(units)-1], question)
		}
		if count == 0 || p.drawCount != nil && count < *p.drawCount {
			if p.draw == "split" {
				return nil, errNoNewQuestions
			}
			return nil, errNotReady
		}
	}
	if len(units) == 0 {
		return nil, errNotReady
	}
	if exam.shuffleQuestions {
		mathrand.Shuffle(len(units), func(i, j int) { units[i], units[j] = units[j], units[i] })
	}
	var paper []newQuestion
	for _, unit := range units {
		for _, question := range unit {
			question.Position = len(paper) + 1
			paper = append(paper, question)
		}
	}
	return paper, nil
}

// insertPaper stores the questions, with the points of each question fixed for this attempt.
func insertPaper(ctx context.Context, tx pgx.Tx, exam examInfo, attemptID string, paper []newQuestion) error {
	paperJSON, err := json.Marshal(paper)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		insert into public.attempt_questions
		  (attempt_id, position, question_id, group_id, option_order, points, penalty, thpt_scale)
		select $1::uuid, n.position, n.question_id, n.group_id, n.option_order, p.points, p.points * n.penalty, n.thpt_scale
		from jsonb_to_recordset($2::jsonb) as n (position integer, question_id uuid, group_id uuid,
		  option_order text[], points numeric, penalty numeric, thpt_scale boolean)
		join public.questions q on q.id = n.question_id
		left join public.exam_points ep on ep.exam_id = $3::uuid and ep.question_number = q.number and $4::boolean
		cross join lateral (select coalesce(ep.points, n.points) as points) p`,
		attemptID, string(paperJSON), exam.id, exam.scoring == "free")
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		update public.attempts set max_score = (
			select sum(points) from public.attempt_questions where attempt_id = $1::uuid)
		where id = $1::uuid and $2::boolean`, attemptID, exam.TotalPoints == nil)
	return err
}

// newCode returns 8 random characters without I, O, 0 and 1.
func newCode() string {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	code := make([]byte, 8)
	rand.Read(code)
	for i, b := range code {
		code[i] = alphabet[int(b)%len(alphabet)]
	}
	return string(code)
}

func (s *server) startAttempt(w http.ResponseWriter, r *http.Request) (any, error) {
	ctx := r.Context()
	exam, err := findExam(ctx, s.db, examCode(r))
	if err != nil {
		return nil, err
	}
	var body struct{ Name, Safekey, Joinkey string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	learner, err := s.currentUser(r)
	if err != nil && !errors.Is(err, errNotSignedIn) {
		return nil, err
	}
	if learner != nil {
		reopened, err := s.reopenAttempt(ctx, exam.id, learner.ID)
		if err != nil {
			return nil, err
		}
		if reopened {
			s.setCookie(w, "attempt", "", "/api/exams/"+exam.Code, -1)
			return startedAttempt{}, nil
		}
	}
	if exam.access == "private" {
		return nil, errNotFound
	}
	name := strings.TrimSpace(body.Name)
	if learner != nil {
		name = learner.Name
	} else if name == "" || utf8.RuneCountInString(name) > 100 || strings.ContainsFunc(name, unicode.IsControl) {
		return nil, errInvalidName
	}
	switch {
	case exam.NeedsSignIn && learner == nil:
		return nil, errSignIn
	case exam.State == "not_open":
		return nil, errNotOpen
	case exam.State == "closed":
		return nil, errClosed
	}
	if exam.NeedsSafekey || exam.NeedsJoinkey {
		if err := s.checkTries(r); err != nil {
			return nil, err
		}
	}
	safekey, joinkey := strings.TrimSpace(body.Safekey), cleanCode(body.Joinkey)
	if exam.NeedsSafekey && subtle.ConstantTimeCompare([]byte(safekey), []byte(*exam.safekey)) == 0 {
		if safekey != "" {
			s.recordFailedTry(r)
		}
		return nil, errWrongSafekey
	}
	if exam.NeedsJoinkey && !shortCodePattern.MatchString(joinkey) {
		return nil, errWrongJoinkey
	}

	if err := s.checkStarts(r); err != nil {
		return nil, err
	}

	var attemptID string
	var learnerID, resumeCode *string
	if learner != nil {
		learnerID = &learner.ID
	} else {
		code := newCode()
		resumeCode = &code
	}
	err = s.begin(ctx, func(tx pgx.Tx) error {
		if learner != nil {
			// Starts of one account run one after another, so two clicks cannot pass the attempt limit.
			_, err := tx.Exec(ctx, `select from public.users where id = $1::uuid for no key update`, learner.ID)
			if err != nil {
				return err
			}
			used, unsubmitted, err := attemptsUsed(ctx, tx, exam.id, learner.ID)
			if err != nil {
				return err
			}
			if unsubmitted > 0 {
				return errAlreadyStarted
			}
			if exam.MaxAttempts != nil && used >= *exam.MaxAttempts {
				return errAttemptsUsed
			}
		}
		err := tx.QueryRow(ctx, `
			insert into public.attempts (exam_id, mode, learner_id, learner_name, max_score, resume_code)
			values ($1::uuid, 'exam', $2::uuid, $3, coalesce($4::float8, 1)::numeric, $5) returning id::text`,
			exam.id, learnerID, name, exam.TotalPoints, resumeCode).Scan(&attemptID)
		if err != nil {
			return err
		}
		if exam.NeedsJoinkey {
			if err := useJoinkey(ctx, tx, exam.id, joinkey, attemptID); err != nil {
				return err
			}
		}
		if err := recordStart(ctx, tx, r); err != nil {
			return err
		}
		paper, err := drawPaper(ctx, tx, exam, learnerID)
		if err != nil {
			return err
		}
		return insertPaper(ctx, tx, exam, attemptID, paper)
	})
	if errors.Is(err, errWrongJoinkey) {
		s.recordFailedTry(r)
	}
	if err != nil && !errors.Is(err, errAlreadyStarted) {
		return nil, err
	}
	if learner != nil {
		s.setCookie(w, "attempt", "", "/api/exams/"+exam.Code, -1) // the session opens it, not a guest cookie
	} else {
		s.setAttemptCookie(w, exam.Code, attemptID)
	}
	return startedAttempt{resumeCode}, nil
}

var errAlreadyStarted = errors.New("the account has an unsubmitted attempt")

// reopenAttempt tells whether the account has an attempt to go on with. One that ran out of time is submitted here.
func (s *server) reopenAttempt(ctx context.Context, examID, userID string) (reopened bool, err error) {
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var id string
		err := tx.QueryRow(ctx, `select id::text from public.attempts
			where exam_id = $1::uuid and learner_id = $2::uuid and submitted_at is null`, examID, userID).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		a, err := loadAttempt(ctx, tx, id)
		if err != nil {
			return err
		}
		if a.submittedAt == nil && a.expired {
			return finish(ctx, tx, a)
		}
		reopened = a.submittedAt == nil
		return nil
	})
	return reopened, err
}

type startedAttempt struct {
	ResumeCode *string `json:"resumeCode"` // null with an account
}

func useJoinkey(ctx context.Context, tx pgx.Tx, examID, code, attemptID string) error {
	tag, err := tx.Exec(ctx, `update public.joinkeys set used_at = now(), attempt_id = $3::uuid
		where code = $1 and exam_id = $2::uuid and used_at is null`, code, examID, attemptID)
	if err != nil || tag.RowsAffected() == 1 {
		return err
	}
	var exists bool
	err = tx.QueryRow(ctx, `select exists (select 1 from public.joinkeys
		where code = $1 and exam_id = $2::uuid)`, code, examID).Scan(&exists)
	if err != nil {
		return err
	}
	if exists {
		return errJoinkeyUsed
	}
	return errWrongJoinkey
}

///////// Take /////////

type group struct {
	ID     string `json:"id"`
	Prompt string `json:"prompt"`
}

type question struct {
	Position int             `json:"position"`
	GroupID  *string         `json:"groupId"`
	Type     string          `json:"type"`
	Prompt   string          `json:"prompt"`
	Content  questionContent `json:"content"`
	Points   float64         `json:"points"`
	Penalty  float64         `json:"penalty"`
	Answer   *answer         `json:"answer"`
	Marked   bool            `json:"marked"`
	*QuestionResult
}

// QuestionResult gives away the answer, so it is only filled for a released result.
// It is exported because encoding/json cannot decode into an embedded pointer to an unexported struct.
type QuestionResult struct {
	Number      int64     `json:"number"`
	Score       float64   `json:"score"`
	Key         answerKey `json:"key"`
	Explanation string    `json:"explanation"`
}

func loadPaper(ctx context.Context, tx pgx.Tx, attemptID string) ([]group, []question, error) {
	rows, _ := tx.Query(ctx, `
		select aq.position, aq.group_id::text, q.type, q.prompt, q.content, aq.option_order,
		       aq.points::float8, aq.penalty::float8, aq.answer, aq.marked
		from public.attempt_questions aq join public.questions q on q.id = aq.question_id
		where aq.attempt_id = $1::uuid order by aq.position`, attemptID)
	questions, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (q question, err error) {
		var order []string
		err = row.Scan(&q.Position, &q.GroupID, &q.Type, &q.Prompt, &q.Content, &order,
			&q.Points, &q.Penalty, &q.Answer, &q.Marked)
		q.Content.Options = ordered(q.Content.Options, order)
		q.Content.Statements = ordered(q.Content.Statements, order)
		q.Content.FixedOrder = false // not for learners
		return q, err
	})
	if err != nil {
		return nil, nil, err
	}
	rows, _ = tx.Query(ctx, `select id::text, prompt from public.question_groups
		where id in (select group_id from public.attempt_questions where attempt_id = $1::uuid)`, attemptID)
	groups, err := pgx.CollectRows(rows, pgx.RowToStructByPos[group])
	return groups, questions, err
}

func ordered(options []option, order []string) []option {
	if order == nil || options == nil {
		return options
	}
	byID := map[string]option{}
	for _, o := range options {
		byID[o.ID] = o
	}
	sorted := make([]option, len(order))
	for i, id := range order {
		sorted[i] = byID[id]
	}
	return sorted
}

type openedAttempt struct {
	LearnerName      string          `json:"learnerName"`
	ResumeCode       *string         `json:"resumeCode"`
	SecondsElapsed   int             `json:"secondsElapsed"`
	SecondsLeft      *int            `json:"secondsLeft"`
	Revision         int64           `json:"revision"`
	PreviousClientID *string         `json:"previousClientId"`
	Highlights       json.RawMessage `json:"highlights"`
	Groups           []group         `json:"groups"`
	Questions        []question      `json:"questions"`
}

func (s *server) openAttempt(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ ClientID, DeviceID string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	clientID, deviceID := strings.ToLower(body.ClientID), strings.ToLower(body.DeviceID)
	if !uuidPattern.MatchString(clientID) || !uuidPattern.MatchString(deviceID) {
		return nil, errInvalidRequest
	}
	var response struct {
		Status  string         `json:"status"`
		Attempt *openedAttempt `json:"attempt"`
	}
	ctx := r.Context()
	err := s.withAttempt(r, func(tx pgx.Tx, a *attempt) error {
		if a.submittedAt != nil {
			response.Status = "submitted"
			return nil
		}
		response.Status = "opened"
		if a.usedByOther(deviceID) {
			// The first conflict is a warning, the second one submits the saved answers.
			if _, err := tx.Exec(ctx, `update public.attempts set device_conflicts = device_conflicts + 1
				where id = $1::uuid`, a.id); err != nil {
				return err
			}
			if a.deviceConflicts > 0 {
				response.Status = "submitted"
				return finish(ctx, tx, a)
			}
			response.Status = "warned"
		}
		_, err := tx.Exec(ctx, `update public.attempts
			set client_id = $2::uuid, device_id = $3::uuid, last_seen_at = now()
			where id = $1::uuid`, a.id, clientID, deviceID)
		if err != nil {
			return err
		}
		groups, questions, err := loadPaper(ctx, tx, a.id)
		response.Attempt = &openedAttempt{
			LearnerName: a.learnerName, ResumeCode: a.resumeCode,
			SecondsElapsed: a.secondsElapsed, SecondsLeft: a.secondsLeft,
			Revision: a.revision, PreviousClientID: a.clientID, Highlights: a.highlights,
			Groups: groups, Questions: questions,
		}
		return err
	})
	return response, err
}

type change struct {
	Position int     `json:"position"`
	Answer   *answer `json:"answer"`
	Marked   bool    `json:"marked"`
}

type saveRequest struct {
	ClientID   string
	Revision   int64
	Changes    []change
	Highlights json.RawMessage
	Closing    bool
}

func readSave(r *http.Request) (saveRequest, error) {
	var body saveRequest
	if err := readBody(r, &body); err != nil {
		return body, err
	}
	body.ClientID = strings.ToLower(body.ClientID)
	if body.Changes == nil {
		body.Changes = []change{} // null is not a JSON array
	}
	if string(body.Highlights) == "null" {
		body.Highlights = nil
	}
	valid := uuidPattern.MatchString(body.ClientID) && body.Revision > 0 &&
		(body.Highlights == nil || body.Highlights[0] == '[' && len(body.Highlights) <= 32<<10 &&
			!strings.Contains(string(body.Highlights), `\u0000`))
	for i, c := range body.Changes {
		if c.Answer == nil {
			continue
		}
		if c.Answer.blank() {
			body.Changes[i].Answer = nil // a blank answer, or text that is not a number, is stored as null
		}
		valid = valid && len(c.Answer.Selected) <= 10 && len(c.Answer.Statements) <= 10
		texts := slices.AppendSeq([]string{c.Answer.Text}, maps.Keys(c.Answer.Statements))
		for _, text := range append(texts, c.Answer.Selected...) {
			valid = valid && len(text) <= 64 && !strings.ContainsRune(text, 0)
		}
	}
	if !valid {
		return body, errInvalidRequest
	}
	return body, nil
}

type saveResponse struct {
	Revision    int64 `json:"revision"`
	SecondsLeft *int  `json:"secondsLeft"`
}

// save is one statement, because it runs every few seconds for every learner.
// It returns pgx.ErrNoRows when nothing was written: submitted, out of time, other device or an old revision.
func save(ctx context.Context, db querier, attemptID string, body saveRequest) (saveResponse, error) {
	response := saveResponse{Revision: body.Revision}
	changes, err := json.Marshal(body.Changes)
	if err != nil {
		return response, err
	}
	var highlights *string
	if body.Highlights != nil {
		text := string(body.Highlights)
		highlights = &text
	}
	err = db.QueryRow(ctx, `
		with saved as (
		  update public.attempts a
		  set revision = $3::bigint, highlights = coalesce($5::jsonb, a.highlights),
		      last_seen_at = case when $6::boolean then null else now() end
		  from public.exams e
		  where a.id = $1::uuid and e.id = a.exam_id
		    and a.submitted_at is null and a.client_id = $2::uuid and a.revision < $3::bigint
		    and not `+expiredSQL+`
		  returning a.id, `+secondsLeftSQL+` as seconds_left
		), changed as (
		  update public.attempt_questions q
		  set answer = c.answer, marked = c.marked
		  from saved, jsonb_to_recordset($4::jsonb) as c (position integer, answer jsonb, marked boolean)
		  where q.attempt_id = saved.id and q.position = c.position
		)
		select seconds_left from saved`,
		attemptID, body.ClientID, body.Revision, string(changes), highlights, body.Closing,
	).Scan(&response.SecondsLeft)
	return response, err
}

func (s *server) saveAttempt(_ http.ResponseWriter, r *http.Request) (any, error) {
	body, err := readSave(r)
	if err != nil {
		return nil, err
	}
	id, err := s.findAttempt(r)
	if err != nil {
		return nil, err
	}
	response, err := save(r.Context(), s.db, id, body)
	if !errors.Is(err, pgx.ErrNoRows) {
		return response, err
	}
	err = s.withAttempt(r, func(_ pgx.Tx, a *attempt) error {
		switch {
		case a.submittedAt != nil:
			return errSubmitted
		case a.clientID == nil || *a.clientID != body.ClientID:
			return errOtherDevice
		case a.revision < body.Revision:
			return fmt.Errorf("attempt %s: revision %d was not saved", a.id, body.Revision)
		}
		response = saveResponse{a.revision, a.secondsLeft} // a retry of something already saved
		return nil
	})
	return response, err
}

func (s *server) submitAttempt(_ http.ResponseWriter, r *http.Request) (any, error) {
	body, err := readSave(r)
	if err != nil {
		return nil, err
	}
	var response struct {
		ChangesSaved bool `json:"changesSaved"`
	}
	err = s.withAttempt(r, func(tx pgx.Tx, a *attempt) error {
		mine := a.clientID != nil && *a.clientID == body.ClientID
		if a.submittedAt == nil {
			if !mine {
				return errOtherDevice
			}
			if a.revision < body.Revision {
				if _, err := save(r.Context(), tx, a.id, body); err != nil {
					return err
				}
				a.revision = body.Revision
			}
			if err := finish(r.Context(), tx, a); err != nil {
				return err
			}
		}
		response.ChangesSaved = mine && a.revision >= body.Revision
		return nil
	})
	return response, err
}

///////// Result /////////

type result struct {
	Code             string     `json:"code"`
	Title            string     `json:"title"`
	Guest            bool       `json:"guest"`
	LearnerName      string     `json:"learnerName"`
	StartedAt        time.Time  `json:"startedAt"`
	SubmittedAt      time.Time  `json:"submittedAt"`
	DurationSeconds  int        `json:"durationSeconds"`
	SubmittedBecause *string    `json:"submittedBecause"`
	QuestionCount    int        `json:"questionCount"`
	Unanswered       int        `json:"unanswered"`
	Score            *float64   `json:"score"`
	MaxScore         float64    `json:"maxScore"`
	ShowScore        string     `json:"showScore"`
	ShowAnswers      string     `json:"showAnswers"`
	ClosesAt         *time.Time `json:"closesAt"`
	Groups           []group    `json:"groups"`
	Questions        []question `json:"questions"`
}

func (s *server) getResult(_ http.ResponseWriter, r *http.Request) (any, error) {
	var response result
	ctx := r.Context()
	err := s.withAttempt(r, func(tx pgx.Tx, a *attempt) error {
		if a.submittedAt == nil {
			return errNotSubmitted
		}
		response = result{
			Guest: a.resumeCode != nil, LearnerName: a.learnerName, StartedAt: a.startedAt, SubmittedAt: *a.submittedAt,
			DurationSeconds: *a.durationSeconds, MaxScore: a.maxScore, Groups: []group{},
		}
		reason := ""
		if a.deviceConflicts > 1 {
			reason = "devices"
		} else if a.deadline != nil && !a.submittedAt.Before(*a.deadline) {
			reason = "time"
		}
		if reason != "" {
			response.SubmittedBecause = &reason
		}
		var finished bool
		err := tx.QueryRow(ctx, `
			select code, title, show_score, show_answers, closes_at, public.exam_finished(id),
			       (select count(*) from public.attempt_questions where attempt_id = $2::uuid),
			       (select count(*) from public.attempt_questions where attempt_id = $2::uuid and answer is null)
			from public.exams where id = $1::uuid`, a.examID, a.id).Scan(
			&response.Code, &response.Title, &response.ShowScore, &response.ShowAnswers, &response.ClosesAt, &finished,
			&response.QuestionCount, &response.Unanswered)
		if err != nil {
			return err
		}
		released := func(setting string) bool {
			return setting == "after_submit" || setting == "after_close" && finished
		}
		if released(response.ShowScore) {
			response.Score = a.score
		}
		if !released(response.ShowAnswers) {
			return nil
		}
		response.Groups, response.Questions, err = loadPaper(ctx, tx, a.id)
		if err != nil {
			return err
		}
		return addAnswers(ctx, tx, a.id, response.Questions)
	})
	return response, err
}

func addAnswers(ctx context.Context, tx pgx.Tx, attemptID string, questions []question) error {
	rows, _ := tx.Query(ctx, `
		select q.number, aq.score::float8, k.answer, k.explanation
		from public.attempt_questions aq
		join public.questions q on q.id = aq.question_id
		join public.question_keys k on k.question_id = q.id
		where aq.attempt_id = $1::uuid order by aq.position`, attemptID)
	answers, err := pgx.CollectRows(rows, pgx.RowToAddrOfStructByPos[QuestionResult])
	if err != nil {
		return err
	}
	if len(answers) != len(questions) {
		return fmt.Errorf("attempt %s: %d questions, %d answers", attemptID, len(questions), len(answers))
	}
	for i := range questions {
		questions[i].QuestionResult = answers[i]
		if places := questions[i].Content.Decimals; places != nil {
			// Show the rounded answer, which is what the learner is compared with.
			value, _, ok := parseNumber(answers[i].Key.Value)
			if !ok {
				return fmt.Errorf("question %d has no usable answer key", answers[i].Number)
			}
			answers[i].Key.Value = roundTo(value, *places).FloatString(*places)
		}
	}
	return nil
}
