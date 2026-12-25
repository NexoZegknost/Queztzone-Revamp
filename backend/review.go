package main

import (
	"context"
	"net/http"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

var errNotDue = &apiError{409, "not_due", "Câu này chưa tới ngày ôn, hoặc vừa được ôn xong."}

// reviewDays is how many days a question rests after it was answered wrong, then after each right review in a row.
// One more right review and the learner knows it for good.
var reviewDays = [...]int{1, 3, 7, 14, 30}

const maxReview = 20 // questions sent at once

// reviewableTypes are the question types a learner can practise alone, with an answer that is scored at once,
// so essays are left out.
var reviewableTypes = []string{"multiple_choice", "true_false", "numeric", "fill_blank", "matching", "ordering"}

const todaySQL = `(now() at time zone 'Asia/Ho_Chi_Minh')::date`

// reviewSQL is the schedule of learner $1, with the types of $2. A question enters it when the latest answer whose key
// is released was not right. It is read from the attempts each time, so a key that is hidden again takes its question
// away, and so does an admin who hides the test. Practice on the wrong answers of an attempt comes right after seeing
// the key, so it does not count as knowing.
const reviewSQL = `
	with released as materialized (` + releasedSQL + `), latest as (
	  select distinct on (q.number) q.number, a.id as attempt_id, aq.position, a.submitted_at, ` + outcomeSQL + ` as outcome
	  from released a
	  join public.attempt_questions aq on aq.attempt_id = a.id
	  join public.questions q on q.id = aq.question_id
	  where a.exam_id not in (select id from public.exams where hidden_reason is not null)
	    and a.retry_of is null and aq.score is not null and q.type = any($2::text[])
	  order by q.number, a.submitted_at desc
	), schedule as (
	  select l.number, l.attempt_id, l.position,
	         case when missed.again then 0 else r.step end as step,
	         case when missed.again then (l.submitted_at at time zone 'Asia/Ho_Chi_Minh')::date + 1 else r.due_on end as due_on
	  from latest l
	  left join public.reviews r on r.user_id = $1::uuid and r.question_number = l.number
	  cross join lateral (select l.outcome <> 'right' and (r.reviewed_at is null or r.reviewed_at < l.submitted_at) as again) missed
	  where missed.again or r.reviewed_at is not null
	)`

type reviewQuestion struct {
	question
	Number int64          `json:"number"`
	Step   int            `json:"step"`
	key    QuestionResult // never sent as it is
}

// loadDue returns the questions to review today, oldest first, or only the one with the given number. They come in the
// version that the learner answered, because the key of a newer one may not be released yet.
func loadDue(ctx context.Context, db querier, userID string, number *int64) ([]reviewQuestion, error) {
	rows, _ := db.Query(ctx, reviewSQL+`
		select s.number, s.step, aq.group_id::text, q.type, q.prompt, q.content, aq.option_order,
		       k.answer, k.explanation
		from schedule s
		join public.attempt_questions aq on aq.attempt_id = s.attempt_id and aq.position = s.position
		join public.questions q on q.id = aq.question_id
		join public.question_keys k on k.question_id = q.id
		where s.due_on <= `+todaySQL+` and ($3::bigint is null or s.number = $3::bigint)
		order by s.due_on, aq.group_id, q.group_position, s.number limit $4::int`,
		userID, reviewableTypes, number, maxReview)
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (q reviewQuestion, err error) {
		var order []string
		err = row.Scan(&q.Number, &q.Step, &q.GroupID, &q.Type, &q.Prompt, &q.Content, &order, &q.key.Key, &q.key.Explanation)
		q.Content.arrange(order)
		return q, err
	})
}

// getReview returns the first questions to review today. Their answers stay out until they are answered.
func (s *server) getReview(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	var response struct {
		Groups    []group          `json:"groups"`
		Questions []reviewQuestion `json:"questions"`
	}
	ctx := r.Context()
	response.Questions, err = loadDue(ctx, s.db, user.ID, nil)
	if err != nil {
		return nil, err
	}
	groupIDs := []string{}
	for i := range response.Questions {
		q := &response.Questions[i]
		q.Position = i + 1
		if q.GroupID != nil {
			groupIDs = append(groupIDs, *q.GroupID)
		}
	}
	response.Groups, err = loadGroups(ctx, s.db, groupIDs)
	return response, err
}

// answerReview scores the answer to a question that is due, shows the right one and plans the next review.
func (s *server) answerReview(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	number, err := strconv.ParseInt(r.PathValue("number"), 10, 64)
	if err != nil {
		return nil, errNotDue
	}
	var body struct{ Answer *answer }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	given, ok := cleanAnswer(body.Answer)
	if !ok {
		return nil, errInvalidRequest
	}
	var response struct {
		Question reviewQuestion `json:"question"`
		NextOn   *string        `json:"nextOn"` // null: known for good
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		// Two clicks run one after another, so the second one finds that the question is not due any more.
		if _, err := tx.Exec(ctx, `select from public.users where id = $1::uuid for no key update`, user.ID); err != nil {
			return err
		}
		due, err := loadDue(ctx, tx, user.ID, &number)
		if err != nil {
			return err
		}
		if len(due) == 0 {
			return errNotDue
		}
		q := due[0]
		result := q.key
		result.Number = number
		credit, err := answeredQuestion{kind: q.Type, content: q.Content, key: result.Key, answer: given, points: 1}.score()
		if err != nil {
			return err
		}
		switch {
		case given == nil:
			result.Outcome = "blank"
		case credit >= 1:
			result.Outcome = "right"
		case credit > 0:
			result.Outcome = "partial"
		default:
			result.Outcome = "wrong"
		}
		q.Answer, q.QuestionResult = given, &result
		if err := q.roundKey(); err != nil {
			return err
		}

		step, mastered := 0, 0
		if result.Outcome == "right" {
			step = q.Step + 1
		}
		var rest *int // days
		if step < len(reviewDays) {
			rest = &reviewDays[step]
		} else {
			mastered = 1
		}
		q.Step = step
		response.Question = q
		err = tx.QueryRow(ctx, `
			insert into public.reviews (user_id, question_number, step, due_on)
			values ($1::uuid, $2::bigint, $3::int, `+todaySQL+` + $4::int)
			on conflict (user_id, question_number) do update
			set step = excluded.step, due_on = excluded.due_on, reviewed_at = excluded.reviewed_at
			returning due_on::text`, user.ID, number, step, rest).Scan(&response.NextOn)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `
			insert into public.study_days as d (user_id, day, reviews, mastered) values ($1::uuid, `+todaySQL+`, 1, $2::int)
			on conflict (user_id, day) do update set reviews = d.reviews + 1, mastered = d.mastered + excluded.mastered`,
			user.ID, mastered)
		return err
	})
	return response, err
}

// recordStudy counts a submitted attempt of an account for the day its work ended, unless it was left blank.
func recordStudy(ctx context.Context, tx pgx.Tx, attemptID string) error {
	_, err := tx.Exec(ctx, `
		insert into public.study_days as d (user_id, day, attempts)
		select a.learner_id, ((a.started_at + make_interval(secs => a.duration_seconds)) at time zone 'Asia/Ho_Chi_Minh')::date,
		       (a.retry_of is null)::int
		from public.attempts a
		where a.id = $1::uuid and a.learner_id is not null
		  and exists (select 1 from public.attempt_questions aq where aq.attempt_id = a.id and aq.answer is not null)
		on conflict (user_id, day) do update set attempts = d.attempts + excluded.attempts`, attemptID)
	return err
}

// getStudy returns what to review and when, the streak, and the totals behind the badges.
func (s *server) getStudy(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	if err := s.submitExpired(ctx, "a.learner_id = $1::uuid", user.ID); err != nil {
		return nil, err
	}
	var response struct {
		Due        int      `json:"due"`       // questions to review today
		Scheduled  int      `json:"scheduled"` // questions that wait for a later day
		NextOn     *string  `json:"nextOn"`    // the first of those days
		Streak     int      `json:"streak"`    // days in a row up to today, or up to yesterday while today has none yet
		BestStreak int      `json:"bestStreak"`
		Today      string   `json:"today"`
		Days       []string `json:"days"` // study days of the last 7 days
		Attempts   int      `json:"attempts"`
		Reviews    int      `json:"reviews"`
		Mastered   int      `json:"mastered"`
	}
	err = s.db.QueryRow(ctx, reviewSQL+`
		select count(*) filter (where due_on <= `+todaySQL+`), count(*) filter (where due_on > `+todaySQL+`),
		       (min(due_on) filter (where due_on > `+todaySQL+`))::text
		from schedule`, user.ID, reviewableTypes).Scan(&response.Due, &response.Scheduled, &response.NextOn)
	if err != nil {
		return nil, err
	}
	var today time.Time
	var days []time.Time
	err = s.db.QueryRow(ctx, `
		select `+todaySQL+`, coalesce(array_agg(day order by day), '{}'), coalesce(sum(attempts), 0), coalesce(sum(reviews), 0),
		       coalesce(sum(mastered), 0)
		from public.study_days where user_id = $1::uuid`, user.ID).Scan(
		&today, &days, &response.Attempts, &response.Reviews, &response.Mastered)
	if err != nil {
		return nil, err
	}
	response.Today, response.Days = today.Format(time.DateOnly), []string{}
	for _, day := range days {
		if day.After(today.AddDate(0, 0, -7)) {
			response.Days = append(response.Days, day.Format(time.DateOnly))
		}
	}
	response.Streak, response.BestStreak = streaks(days, today)
	return response, nil
}

// streaks needs the days in order, each one once.
func streaks(days []time.Time, today time.Time) (current, best int) {
	for i, day := range days {
		if i == 0 || !day.Equal(days[i-1].AddDate(0, 0, 1)) {
			current = 0
		}
		current++
		best = max(best, current)
	}
	if len(days) == 0 || days[len(days)-1].Before(today.AddDate(0, 0, -1)) {
		current = 0
	}
	return current, best
}
