package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/jackc/pgx/v5"
)

// withOpenAttempt is withAttempt for a page that holds the attempt and may change it.
func (s *server) withOpenAttempt(r *http.Request, clientID string, handle func(pgx.Tx, *attempt) error) error {
	return s.withAttempt(r, func(tx pgx.Tx, a *attempt) error {
		switch {
		case a.submittedAt != nil:
			return errSubmitted
		case a.clientID == nil || *a.clientID != strings.ToLower(clientID):
			return errOtherDevice
		}
		return handle(tx, a)
	})
}

type openQuestion struct {
	Groups   []group  `json:"groups"`
	Question question `json:"question"`
}

func loadOpenQuestion(ctx context.Context, tx pgx.Tx, attemptID string, position int) (q openQuestion, err error) {
	groups, questions, err := loadPaper(ctx, tx, attemptID, position)
	if err != nil {
		return q, err
	}
	if len(questions) != 1 {
		return q, fmt.Errorf("attempt %s: no question %d", attemptID, position)
	}
	err = addAnswers(ctx, tx, attemptID, questions)
	return openQuestion{groups, questions[0]}, err
}

// nextQuestion opens the first arena question that is not locked, and starts its clock if it was not open yet.
func (s *server) nextQuestion(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ ClientID string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	var response openQuestion
	ctx := r.Context()
	err := s.withOpenAttempt(r, body.ClientID, func(tx pgx.Tx, a *attempt) error {
		if a.mode != "arena" {
			return errInvalidRequest
		}
		var position int
		err := tx.QueryRow(ctx, `
			update public.attempt_questions set opened_at = coalesce(opened_at, now())
			where attempt_id = $1::uuid and position = (
				select min(position) from public.attempt_questions where attempt_id = $1::uuid and locked_at is null)
			returning position`, a.id).Scan(&position)
		if err != nil {
			return err
		}
		response, err = loadOpenQuestion(ctx, tx, a.id, position)
		return err
	})
	return response, err
}

// lockAnswer stores the final answer to a practice or arena question, scores it and shows the right one.
// Locking the last question submits the attempt.
func (s *server) lockAnswer(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct {
		ClientID string
		Position int
		Answer   *answer
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	final, ok := cleanAnswer(body.Answer)
	if !ok || body.Position < 1 {
		return nil, errInvalidRequest
	}
	answerJSON := "null"
	if final != nil {
		raw, err := json.Marshal(final)
		if err != nil {
			return nil, err
		}
		answerJSON = string(raw)
	}
	var response struct {
		Question  question `json:"question"`
		Submitted bool     `json:"submitted"`
	}
	ctx := r.Context()
	err := s.withOpenAttempt(r, body.ClientID, func(tx pgx.Tx, a *attempt) error {
		if a.mode == "exam" {
			return errInvalidRequest
		}
		// The network gets 2 seconds. An arena answer later than that is locked as a blank one.
		tag, err := tx.Exec(ctx, `
			update public.attempt_questions aq
			set locked_at = now(), answer = case when a.mode = 'practice'
			  or now() < aq.opened_at + make_interval(secs => a.question_seconds + 2) then nullif($3::jsonb, 'null') end
			from public.attempts a
			where a.id = $1::uuid and aq.attempt_id = a.id and aq.position = $2::int and aq.locked_at is null
			  and (a.mode = 'practice' or aq.opened_at is not null)`, a.id, body.Position, answerJSON)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 1 {
			if _, _, _, err := scoreAnswers(ctx, tx, a.id, body.Position); err != nil {
				return err
			}
		}
		var locked, last bool
		err = tx.QueryRow(ctx, `select coalesce(bool_or(position = $2::int and locked_at is not null), false),
			bool_and(locked_at is not null) from public.attempt_questions where attempt_id = $1::uuid`,
			a.id, body.Position).Scan(&locked, &last)
		if err != nil {
			return err
		}
		if !locked { // no such question, or not opened yet
			return errInvalidRequest
		}
		if last {
			if err := finish(ctx, tx, a); err != nil {
				return err
			}
		}
		// Locking twice returns the same result, in case the first response got lost.
		q, err := loadOpenQuestion(ctx, tx, a.id, body.Position)
		response.Question, response.Submitted = q.Question, last
		return err
	})
	return response, err
}

// retryAttempt starts practice on the questions of the last attempt that did not earn all their points.
func (s *server) retryAttempt(w http.ResponseWriter, r *http.Request) (any, error) {
	ctx := r.Context()
	exam, err := findExam(ctx, s.db, examCode(r))
	if err != nil {
		return nil, err
	}
	if err := s.checkStarts(r); err != nil {
		return nil, err
	}
	var id string
	var response startedAttempt
	err = s.withAttempt(r, func(tx pgx.Tx, a *attempt) error {
		if a.mode != "practice" {
			return errInvalidRequest
		}
		if a.submittedAt == nil { // already started, for example by a second click
			id, response.ResumeCode = a.id, a.resumeCode
			return nil
		}
		if exam.access == "private" || exam.State != "open" {
			return errClosed
		}
		err := tx.QueryRow(ctx, `select id::text, resume_code from public.attempts
			where retry_of = $1::uuid and submitted_at is null`, a.id).Scan(&id, &response.ResumeCode)
		if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		var wrong int
		err = tx.QueryRow(ctx, `select count(*) from public.attempt_questions
			where attempt_id = $1::uuid and score < points`, a.id).Scan(&wrong)
		if err != nil {
			return err
		}
		if wrong == 0 {
			return errInvalidRequest
		}
		if a.resumeCode != nil {
			code := newCode()
			response.ResumeCode = &code
		}
		err = tx.QueryRow(ctx, `
			insert into public.attempts (exam_id, mode, retry_of, learner_id, learner_name, max_score, resume_code)
			select a.exam_id, a.mode, a.id, a.learner_id, a.learner_name, coalesce($2::float8::numeric, (
			         select sum(points) from public.attempt_questions where attempt_id = a.id and score < points)), $3
			from public.attempts a where a.id = $1::uuid returning id::text`,
			a.id, exam.TotalPoints, response.ResumeCode).Scan(&id)
		if err != nil {
			return err
		}
		if err := recordStart(ctx, tx, r); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			insert into public.attempt_questions (attempt_id, position, question_id, group_id, option_order, points, thpt_scale)
			select $2::uuid, row_number() over (order by position), question_id, group_id,
			       case when option_order is not null then array(select o from unnest(option_order) as o order by random()) end,
			       points, thpt_scale
			from public.attempt_questions where attempt_id = $1::uuid and score < points`, a.id, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	if response.ResumeCode != nil {
		s.setAttemptCookie(w, exam.Code, id)
	}
	return response, nil
}

type rankedAttempt struct {
	Place           int     `json:"place"`
	LearnerName     string  `json:"learnerName"`
	Score           float64 `json:"score"`
	DurationSeconds int     `json:"durationSeconds"`
	Mine            bool    `json:"mine"`
}

// getLeaderboard shows the best 100 attempts and the one of this browser, to learners who submitted and to the owner.
func (s *server) getLeaderboard(_ http.ResponseWriter, r *http.Request) (any, error) {
	ctx := r.Context()
	exam, err := findExam(ctx, s.db, examCode(r))
	if err != nil {
		return nil, err
	}
	if exam.Mode != "arena" {
		return nil, errNotFound
	}
	owner := false
	u, err := s.currentUser(r)
	if err == nil {
		err = s.db.QueryRow(ctx, `select owner_id = $2::uuid from public.exams where id = $1::uuid`, exam.id, u.ID).Scan(&owner)
	}
	if err != nil && !errors.Is(err, errNotSignedIn) {
		return nil, err
	}
	var mine *string
	if !owner {
		err := s.withAttempt(r, func(_ pgx.Tx, a *attempt) error {
			if a.submittedAt == nil {
				return errNotSubmitted
			}
			mine = &a.id
			return nil
		})
		if err != nil {
			return nil, err
		}
	}
	if err := s.submitExpired(ctx, "a.exam_id = $1::uuid", exam.id); err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(ctx, `
		select place, learner_name, score, duration_seconds, mine, total from (
		  select rank() over (order by score desc, duration_seconds, submitted_at) as place, learner_name,
		         score::float8, duration_seconds, coalesce(id = $2::uuid, false) as mine, count(*) over () as total
		  from public.attempts where exam_id = $1::uuid and mode = 'arena' and submitted_at is not null
		) ranked
		where place <= 100 or mine order by place, learner_name`, exam.id, mine)
	total := 0
	attempts, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (a rankedAttempt, err error) {
		err = row.Scan(&a.Place, &a.LearnerName, &a.Score, &a.DurationSeconds, &a.Mine, &total)
		return a, err
	})
	return map[string]any{"attempts": attempts, "total": total}, err
}
