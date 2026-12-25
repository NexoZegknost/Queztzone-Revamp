package main

import (
	"errors"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

///////// Past attempts of an account /////////

func (s *server) findPastAttempt(r *http.Request, id string) (string, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return "", err
	}
	if !uuidPattern.MatchString(id) {
		return "", errAttemptNotFound
	}
	err = s.db.QueryRow(r.Context(), `select id::text from public.attempts
		where id = $1::uuid and learner_id = $2::uuid`, id, user.ID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errAttemptNotFound
	}
	return id, err
}

type pastAttempt struct {
	ID              string     `json:"id"`
	Title           string     `json:"title"`
	Mode            string     `json:"mode"`
	Retry           bool       `json:"retry"` // practice on the wrong answers of an earlier attempt
	SubmittedAt     time.Time  `json:"submittedAt"`
	DurationSeconds int        `json:"durationSeconds"`
	Score           *float64   `json:"score"` // null: not released yet, as in getResult
	MaxScore        float64    `json:"maxScore"`
	Ungraded        int        `json:"ungraded"` // essays waiting for the Lecturer
	ClosesAt        *time.Time `json:"closesAt"`
}

func (s *server) listPastAttempts(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	offset, err := readOffset(r)
	if err != nil {
		return nil, err
	}
	if err := s.submitExpired(r.Context(), "a.learner_id = $1::uuid", user.ID); err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(r.Context(), `
		select a.id::text, e.title, a.mode, a.retry_of is not null, a.submitted_at, a.duration_seconds,
		       case when e.show_score = 'after_submit' or public.exam_finished(e.id) then a.score::float8 end,
		       a.max_score::float8, e.closes_at,
		       (select count(*) from public.attempt_questions where attempt_id = a.id and score is null), count(*) over ()
		from public.attempts a join public.exams e on e.id = a.exam_id
		where a.learner_id = $1::uuid and a.submitted_at is not null
		order by a.submitted_at desc, a.id limit $2::int offset $3::bigint`, user.ID, pageSize, offset)
	total := 0
	attempts, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (a pastAttempt, err error) {
		err = row.Scan(&a.ID, &a.Title, &a.Mode, &a.Retry, &a.SubmittedAt, &a.DurationSeconds, &a.Score, &a.MaxScore, &a.ClosesAt, &a.Ungraded, &total)
		return a, err
	})
	return map[string]any{"attempts": attempts, "total": total}, err
}

///////// Feedback /////////

const maxFeedback = 20 // per attempt

var (
	errTooMuchFeedback  = &apiError{409, "too_much_feedback", "Mỗi lần làm bài gửi được tối đa 20 góp ý."}
	errFeedbackNotFound = &apiError{404, "feedback_not_found", "Không tìm thấy góp ý này."}
)

func (s *server) sendFeedback(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct {
		Position *int // null: about the whole test
		Message  string
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	message := strings.TrimSpace(body.Message)
	if message == "" || utf8.RuneCountInString(message) > 2000 {
		return nil, errInvalidRequest
	}
	err := s.withAttempt(r, func(tx pgx.Tx, a *attempt) error {
		if a.submittedAt == nil {
			return errNotSubmitted
		}
		var count int
		err := tx.QueryRow(r.Context(), `select count(*) from public.feedback where attempt_id = $1::uuid`, a.id).Scan(&count)
		if err != nil {
			return err
		}
		if count >= maxFeedback {
			return errTooMuchFeedback
		}
		_, err = tx.Exec(r.Context(), `insert into public.feedback (attempt_id, position, message)
			values ($1::uuid, $2::int, $3)`, a.id, body.Position, message)
		return err
	})
	return struct{}{}, badReference(err)
}

type listedFeedback struct {
	ID          string    `json:"id"`
	LearnerName string    `json:"learnerName"`
	Email       *string   `json:"email"`     // the username if there is no email, null for a guest
	StartedAt   time.Time `json:"startedAt"` // of the attempt, to tell attempts of one learner apart
	Position    *int      `json:"position"`  // null: about the whole test
	Number      *int64    `json:"number"`
	Message     string    `json:"message"`
	CreatedAt   time.Time `json:"createdAt"`
	Read        bool      `json:"read"`
}

// listFeedback shows unread feedback first.
func (s *server) listFeedback(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	offset, err := readOffset(r)
	if err != nil {
		return nil, err
	}
	total := 0
	var feedback []listedFeedback
	err = pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		id, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		rows, _ := tx.Query(r.Context(), `
			select f.id::text, a.learner_name, coalesce(u.email, u.username), a.started_at, f.position, q.number, f.message, f.created_at,
			       f.read_at is not null, count(*) over ()
			from public.feedback f
			join public.attempts a on a.id = f.attempt_id
			left join public.users u on u.id = a.learner_id
			left join public.attempt_questions aq on aq.attempt_id = f.attempt_id and aq.position = f.position
			left join public.questions q on q.id = aq.question_id
			where a.exam_id = $1::uuid
			order by f.read_at is not null, f.created_at desc, f.id limit $2::int offset $3::bigint`, id, pageSize, offset)
		feedback, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (f listedFeedback, err error) {
			err = row.Scan(&f.ID, &f.LearnerName, &f.Email, &f.StartedAt, &f.Position, &f.Number, &f.Message, &f.CreatedAt,
				&f.Read, &total)
			return f, err
		})
		return err
	})
	return map[string]any{"feedback": feedback, "total": total}, err
}

func (s *server) markFeedback(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Read bool }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	id := r.PathValue("feedback")
	if !uuidPattern.MatchString(id) {
		return nil, errFeedbackNotFound
	}
	tag, err := s.db.Exec(r.Context(), `
		update public.feedback f set read_at = case when $3::boolean then coalesce(f.read_at, now()) end
		from public.attempts a join public.exams e on e.id = a.exam_id
		where f.id = $1::uuid and a.id = f.attempt_id and e.owner_id = $2::uuid`, id, owner.ID, body.Read)
	if err == nil && tag.RowsAffected() == 0 {
		err = errFeedbackNotFound
	}
	return struct{}{}, err
}
