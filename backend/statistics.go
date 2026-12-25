package main

import (
	"cmp"
	"fmt"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

// creditSQL is the part of a scored question that was answered right, from 0 to 1. Unlike the score it leaves out
// the speed in an arena and the penalty for a wrong answer.
const creditSQL = `greatest(0, least(1, coalesce(aq.score::float8 / nullif(aq.points::float8 * ` + speedSQL + `, 0), 0)))`

func (s *server) getLearnerResult(_ http.ResponseWriter, r *http.Request) (any, error) {
	var response result
	err := s.withOwnAttempt(r, func(tx pgx.Tx, a *attempt) (err error) {
		response, err = loadResult(r.Context(), tx, a, true)
		return err
	})
	return response, err
}

///////// One exam, for its Lecturer /////////

type examStatistics struct {
	Attempts int `json:"attempts"` // submitted, without practice on wrong answers
	Ungraded int `json:"ungraded"` // the ones of them that still wait for a score, left out of the numbers below
	// The scores below are shares of the highest possible score, null without attempts, and negative with penalties.
	Average        *float64            `json:"average"`
	Median         *float64            `json:"median"`
	Lowest         *float64            `json:"lowest"`
	Highest        *float64            `json:"highest"`
	AverageSeconds *float64            `json:"averageSeconds"`
	MaxScore       *float64            `json:"maxScore"`  // null: not the same for all attempts
	Histogram      [10]int             `json:"histogram"` // attempts below 10%, from 10% to below 20%, ..., from 90%
	Questions      []questionStatistic `json:"questions"`
}

type questionStatistic struct {
	Number  int64   `json:"number"`
	Old     bool    `json:"old"` // there is a newer version with the same number
	Type    string  `json:"type"`
	Prompt  string  `json:"prompt"`
	Chapter *string `json:"chapter"`
	Level   *int    `json:"level"`
	Count   int     `json:"count"` // scored answers, blank ones too
	Right   int     `json:"right"`
	Partial int     `json:"partial"`
	Wrong   int     `json:"wrong"`
	Blank   int     `json:"blank"`
	Credit  float64 `json:"credit"` // average part answered right, 0 to 1
	// Correlation between this question and the whole score, null if one of them never differs.
	Correlation *float64   `json:"correlation"`
	Tally       []tallyRow `json:"tally"`
}

// tallyRow counts one option, one statement or one typed number, see tally.
type tallyRow struct {
	Text    string `json:"text"`
	Correct bool   `json:"correct"`
	Count   int    `json:"count"`
}

type countedAnswer struct {
	answer answer
	count  int
}

// talliedTypes are the question types whose answers tally understands. The answers of others are not even loaded.
var talliedTypes = []string{"multiple_choice", "true_false", "numeric"}

// tally sums up the answers to a question that are not blank.
func tally(kind string, content questionContent, key answerKey, answers []countedAnswer) ([]tallyRow, error) {
	rows := []tallyRow{}
	switch kind {
	case "multiple_choice": // how many chose each option, and is it a right one
		for _, o := range content.Options {
			row := tallyRow{Text: o.Text, Correct: slices.Contains(key.Correct, o.ID)}
			for _, a := range answers {
				if slices.Contains(a.answer.Selected, o.ID) {
					row.Count += a.count
				}
			}
			rows = append(rows, row)
		}
	case "true_false": // how many judged each statement right, and is it true
		for _, o := range content.Statements {
			row := tallyRow{Text: o.Text, Correct: key.Statements[o.ID]}
			for _, a := range answers {
				if got, answered := a.answer.Statements[o.ID]; answered && got == row.Correct {
					row.Count += a.count
				}
			}
			rows = append(rows, row)
		}
	case "numeric": // the right number, even if nobody typed it, and the most common others
		value, _, ok := parseNumber(key.Value)
		if !ok {
			return nil, fmt.Errorf("numeric question with key %q", key.Value)
		}
		right := cleanNumber(key.Value)
		if content.Decimals != nil {
			right = value.FloatString(*content.Decimals)
		}
		counts := map[string]int{right: 0}
		for _, a := range answers {
			counts[cleanNumber(a.answer.Text)] += a.count
		}
		for text, count := range counts {
			score, err := answeredQuestion{kind: kind, content: content, key: key, answer: &answer{Text: text}, points: 1}.score()
			if err != nil {
				return nil, err
			}
			rows = append(rows, tallyRow{text, score > 0, count})
		}
		slices.SortFunc(rows, func(a, b tallyRow) int {
			if a.Correct != b.Correct {
				if a.Correct {
					return -1
				}
				return 1
			}
			return cmp.Or(cmp.Compare(b.Count, a.Count), cmp.Compare(a.Text, b.Text))
		})
		rows = rows[:min(6, len(rows))]
	}
	return rows, nil
}

func (s *server) getStatistics(_ http.ResponseWriter, r *http.Request) (any, error) {
	id, err := s.ownExam(r)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	if err := s.submitExpired(ctx, "a.exam_id = $1::uuid", id); err != nil {
		return nil, err
	}
	var stats examStatistics
	// One snapshot, so that an attempt submitted meanwhile is in all of the numbers or in none.
	err = pgx.BeginTxFunc(ctx, s.db, pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `
			select count(*), count(*) - count(score), avg(share), percentile_cont(0.5) within group (order by share), min(share), max(share),
			       avg(duration_seconds)::float8, case when min(max_score) = max(max_score) then min(max_score)::float8 end
			from (select *, (score / max_score)::float8 as share from public.attempts) a
			where exam_id = $1::uuid and submitted_at is not null and retry_of is null`, id).Scan(
			&stats.Attempts, &stats.Ungraded, &stats.Average, &stats.Median, &stats.Lowest, &stats.Highest, &stats.AverageSeconds, &stats.MaxScore)
		if err != nil {
			return err
		}
		var bin, count int
		rows, _ := tx.Query(ctx, `
			select greatest(0, least(9, floor(score * 10 / max_score)))::int, count(*) from public.attempts
			where exam_id = $1::uuid and score is not null and retry_of is null group by 1`, id)
		if _, err := pgx.ForEachRow(rows, []any{&bin, &count}, func() error {
			stats.Histogram[bin] = count
			return nil
		}); err != nil {
			return err
		}

		answers := map[string][]countedAnswer{}
		rows, _ = tx.Query(ctx, `
			select aq.question_id::text, aq.answer, count(*)
			from public.attempts a
			join public.attempt_questions aq on aq.attempt_id = a.id
			join public.questions q on q.id = aq.question_id
			where a.exam_id = $1::uuid and a.submitted_at is not null and a.retry_of is null
			  and aq.score is not null and aq.answer is not null and q.type = any($2::text[])
			group by 1, 2`, id, talliedTypes)
		if _, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (struct{}, error) {
			var question string
			var a countedAnswer
			err := row.Scan(&question, &a.answer, &a.count)
			answers[question] = append(answers[question], a)
			return struct{}{}, err
		}); err != nil {
			return err
		}

		rows, _ = tx.Query(ctx, `
			select q.id::text, q.number, exists (
			         select 1 from public.questions n where n.number = q.number and n.created_at > q.created_at),
			       q.type, q.prompt, c.title, coalesce(q.level, g.level), q.content, k.answer,
			       m.count, m.rights, m.partials, m.wrongs, m.blanks, m.credit, m.correlation
			from (
			  select question_id, count(*) as count, count(*) filter (where outcome = 'right') as rights,
			         count(*) filter (where outcome = 'partial') as partials, count(*) filter (where outcome = 'wrong') as wrongs,
			         count(*) filter (where outcome = 'blank') as blanks, avg(credit) as credit, corr(credit, share) as correlation
			  from (
			    select aq.question_id, `+outcomeSQL+` as outcome, `+creditSQL+` as credit, (a.score / a.max_score)::float8 as share
			    from public.attempts a join public.attempt_questions aq on aq.attempt_id = a.id
			    where a.exam_id = $1::uuid and a.submitted_at is not null and a.retry_of is null and aq.score is not null
			  ) scored
			  group by question_id
			) m
			join public.questions q on q.id = m.question_id
			join public.question_keys k on k.question_id = q.id
			left join public.question_groups g on g.id = q.group_id
			left join public.chapters c on c.id = coalesce(g.chapter_id, q.chapter_id)
			order by q.number, q.created_at`, id)
		stats.Questions, err = pgx.CollectRows(rows, func(row pgx.CollectableRow) (q questionStatistic, err error) {
			var id string
			var content questionContent
			var key answerKey
			err = row.Scan(&id, &q.Number, &q.Old, &q.Type, &q.Prompt, &q.Chapter, &q.Level, &content, &key,
				&q.Count, &q.Right, &q.Partial, &q.Wrong, &q.Blank, &q.Credit, &q.Correlation)
			if err != nil {
				return q, err
			}
			q.Tally, err = tally(q.Type, content, key, answers[id])
			return q, err
		})
		return err
	})
	return stats, err
}

///////// All exams of a learner /////////

type progressAttempt struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Mode        string    `json:"mode"`
	SubmittedAt time.Time `json:"submittedAt"`
	Score       float64   `json:"score"`
	MaxScore    float64   `json:"maxScore"`
}

// skill sums up the latest answers of a learner to the questions of one chapter, level and type.
type skill struct {
	Bank    string  `json:"bank"`
	Chapter *string `json:"chapter"`
	Level   *int    `json:"level"`
	Type    string  `json:"type"`
	Count   int     `json:"count"`
	Credit  float64 `json:"credit"` // average part answered right, 0 to 1
}

const maxProgress = 100 // attempts on the chart

// releasedSQL is the submitted attempts of learner $1 whose answers getResult would show.
const releasedSQL = `select a.* from public.attempts a join public.exams e on e.id = a.exam_id
	where a.learner_id = $1::uuid and a.submitted_at is not null
	  and (e.show_answers = 'after_submit' or e.show_answers = 'after_close' and public.exam_finished(e.id))`

// getProgress only uses what getResult would show: scores once they are released, and right or wrong answers only
// where the answers are released. A chapter with a single question would give away a hidden one.
func (s *server) getProgress(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	if err := s.submitExpired(ctx, "a.learner_id = $1::uuid", user.ID); err != nil {
		return nil, err
	}
	var response struct {
		Submitted int               `json:"submitted"` // with the ones whose score is hidden, without practice on wrong answers
		Seconds   int               `json:"seconds"`   // time spent on all submitted attempts
		Attempts  []progressAttempt `json:"attempts"`  // the newest ones, oldest first
		Skills    []skill           `json:"skills"`
	}
	err = s.db.QueryRow(ctx, `select count(*) filter (where retry_of is null), coalesce(sum(duration_seconds), 0)
		from public.attempts where learner_id = $1::uuid and submitted_at is not null`, user.ID).Scan(
		&response.Submitted, &response.Seconds)
	if err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(ctx, `
		select a.id::text, e.title, a.mode, a.submitted_at, a.score::float8, a.max_score::float8
		from public.attempts a join public.exams e on e.id = a.exam_id
		where a.learner_id = $1::uuid and a.score is not null and a.retry_of is null
		  and (e.show_score = 'after_submit' or public.exam_finished(e.id))
		order by a.submitted_at desc, a.id limit $2::int`, user.ID, maxProgress)
	response.Attempts, err = pgx.CollectRows(rows, pgx.RowToStructByPos[progressAttempt])
	if err != nil {
		return nil, err
	}
	slices.Reverse(response.Attempts)
	rows, _ = s.db.Query(ctx, `
		with released as materialized (`+releasedSQL+`), latest as (
		  select distinct on (q.number) q.id, q.bank_id, q.group_id, q.chapter_id, q.level, q.type, `+creditSQL+` as credit
		  from released a
		  join public.attempt_questions aq on aq.attempt_id = a.id
		  join public.questions q on q.id = aq.question_id
		  where aq.score is not null
		  order by q.number, a.submitted_at desc
		)
		select b.title, c.title, coalesce(l.level, g.level)::int, l.type, count(*), avg(l.credit)
		from latest l
		join public.banks b on b.id = l.bank_id
		left join public.question_groups g on g.id = l.group_id
		left join public.chapters c on c.id = coalesce(g.chapter_id, l.chapter_id)
		group by b.id, c.id, 3, l.type
		order by b.title, b.id, c.position nulls last, 3, l.type`, user.ID)
	response.Skills, err = pgx.CollectRows(rows, pgx.RowToStructByPos[skill])
	return response, err
}
