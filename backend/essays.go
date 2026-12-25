package main

import (
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

var (
	errEssayInArena  = &apiError{409, "essay_in_arena", "Đấu trường chưa dùng được câu tự luận. Chọn gói khác hoặc bỏ câu tự luận khỏi gói."}
	errEssayNotFound = &apiError{404, "essay_not_found", "Không tìm thấy bài tự luận này."}
	errInvalidGrade  = &apiError{400, "invalid_grade", "Điểm phải từ 0 đến điểm tối đa của câu."}
)

type listedEssay struct {
	ID          string    `json:"id"` // attempt and position, only to tell the rows apart
	AttemptID   string    `json:"attemptId"`
	Position    int       `json:"position"`
	LearnerName string    `json:"learnerName"`
	Email       *string   `json:"email"` // as in listedAttempt
	SubmittedAt time.Time `json:"submittedAt"`
	Number      int64     `json:"number"`
	GroupPrompt string    `json:"groupPrompt"`
	Prompt      string    `json:"prompt"`
	Explanation string    `json:"explanation"`
	Essay       string    `json:"essay"`
	Points      float64   `json:"points"`
	Score       *float64  `json:"score"` // null: waiting
	Comment     string    `json:"comment"`
}

// listEssays returns the submitted essays that wait for a score, or the scored ones, with the same question together.
func (s *server) listEssays(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	ctx, id := r.Context(), r.PathValue("exam")
	if !uuidPattern.MatchString(id) {
		return nil, errExamNotFound
	}
	offset, err := readOffset(r)
	if err != nil {
		return nil, err
	}
	var owned bool
	err = s.db.QueryRow(ctx, `select exists (select 1 from public.exams where id = $1::uuid and owner_id = $2::uuid)`,
		id, owner.ID).Scan(&owned)
	if err != nil {
		return nil, err
	}
	if !owned {
		return nil, errExamNotFound
	}
	if err := s.submitExpired(ctx, "a.exam_id = $1::uuid", id); err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(ctx, `
		select aq.attempt_id::text || '-' || aq.position, aq.attempt_id::text, aq.position, a.learner_name, coalesce(u.email, u.username),
		       a.submitted_at, q.number, coalesce(g.prompt, ''), q.prompt, k.explanation, aq.answer ->> 'essay',
		       aq.points::float8, aq.score::float8, aq.comment, count(*) over ()
		from public.attempts a
		join public.attempt_questions aq on aq.attempt_id = a.id
		join public.questions q on q.id = aq.question_id and q.type = 'essay'
		join public.question_keys k on k.question_id = q.id
		left join public.question_groups g on g.id = aq.group_id
		left join public.users u on u.id = a.learner_id
		where a.exam_id = $1::uuid and a.submitted_at is not null and aq.answer ->> 'essay' is not null
		  and (aq.score is not null) = $2::boolean
		order by q.number, a.submitted_at, a.id limit $3::int offset $4::bigint`,
		id, r.URL.Query().Get("graded") == "true", pageSize, offset)
	total := 0
	essays, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (e listedEssay, err error) {
		err = row.Scan(&e.ID, &e.AttemptID, &e.Position, &e.LearnerName, &e.Email, &e.SubmittedAt, &e.Number, &e.GroupPrompt,
			&e.Prompt, &e.Explanation, &e.Essay, &e.Points, &e.Score, &e.Comment, &total)
		return e, err
	})
	return map[string]any{"essays": essays, "total": total}, err
}

// gradeEssay stores the score of one essay. The attempt gets its total once no essay waits any more.
func (s *server) gradeEssay(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct {
		Score   *float64
		Comment string
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	comment := strings.TrimSpace(body.Comment)
	position, err := strconv.Atoi(r.PathValue("position"))
	if err != nil || position < 1 || position > math.MaxInt32 {
		return nil, errEssayNotFound
	}
	if utf8.RuneCountInString(comment) > 2000 || strings.ContainsRune(comment, 0) {
		return nil, errInvalidRequest
	}
	if body.Score == nil {
		return nil, errInvalidGrade
	}
	var response struct {
		Ungraded int `json:"ungraded"` // essays of this attempt still waiting
	}
	ctx := r.Context()
	err = s.withOwnAttempt(r, func(tx pgx.Tx, a *attempt) error {
		if a.submittedAt == nil {
			return errNotSubmitted
		}
		rows, _ := tx.Query(ctx, `select aq.points::float8 from public.attempt_questions aq
			join public.questions q on q.id = aq.question_id
			where aq.attempt_id = $1::uuid and aq.position = $2::int and q.type = 'essay' and aq.answer ->> 'essay' is not null`,
			a.id, position)
		points, err := pgx.CollectExactlyOneRow(rows, pgx.RowTo[float64])
		if errors.Is(err, pgx.ErrNoRows) {
			return errEssayNotFound
		}
		if err != nil {
			return err
		}
		if *body.Score < 0 || *body.Score > points {
			return errInvalidGrade
		}
		_, err = tx.Exec(ctx, `update public.attempt_questions set score = $3::float8::numeric, comment = $4
			where attempt_id = $1::uuid and position = $2::int`, a.id, position, *body.Score, comment)
		if err != nil {
			return err
		}
		var earned, possible float64
		err = tx.QueryRow(ctx, `select coalesce(sum(score), 0)::float8, sum(points)::float8, count(*) - count(score)
			from public.attempt_questions where attempt_id = $1::uuid`, a.id).Scan(&earned, &possible, &response.Ungraded)
		if err != nil || response.Ungraded > 0 {
			return err
		}
		// The first time stays, because it decides when the email with the score is due.
		_, err = tx.Exec(ctx, `update public.attempts set score = $2::float8::numeric, graded_at = coalesce(graded_at, now())
			where id = $1::uuid`, a.id, totalScore(earned, possible, a.maxScore))
		return err
	})
	return response, err
}
