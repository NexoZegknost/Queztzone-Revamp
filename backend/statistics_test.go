package main

import (
	"math"
	"testing"
)

func near(got *float64, want float64) bool { return got != nil && math.Abs(*got-want) < 0.001 }

func (a app) examID(code string) string {
	a.Helper()
	return a.text(`select id::text from public.exams where code = $1`, code)
}

// submit takes a test with the given questions answered wrong, and the others right or, if blank, not at all.
func (b browser) submit(code, name string, blank bool, wrong ...int) []question {
	b.Helper()
	b.start(code, `{"name":"`+name+`"}`)
	questions := b.open(code, client1, device1).Attempt.Questions
	var changes []change
	if !blank {
		changes = b.answers(questions, wrong...)
	}
	b.call("POST", "/api/exams/"+code+"/attempt/submit", saveBody(client1, 1, changes...), 200, nil)
	return questions
}

func TestStatistics(t *testing.T) {
	a := newApp(t)
	owner := a.ownerOfSample()
	id := a.examID(sampleCode)
	path := "/api/manage/exams/" + id + "/statistics"
	var stats examStatistics
	owner.call("GET", path, "", 200, &stats)
	if stats.Attempts != 0 || stats.Average != nil || stats.Questions == nil || len(stats.Questions) != 0 {
		t.Errorf("no attempts: %+v", stats)
	}

	// Everyone gets 11 of 12 questions, so each wrong answer costs 10/11.
	a.browser().submit(sampleCode, "An", false)
	missedPrompt := a.browser().submit(sampleCode, "Bình", false, 1)[0].Prompt
	a.browser().submit(sampleCode, "Chi", true)
	running := a.browser()
	running.start(sampleCode, `{"name":"Dũng"}`)

	owner.call("GET", path, "", 200, &stats)
	if stats.Attempts != 3 || stats.Ungraded != 0 || !near(stats.Average, (1+0.909+0)/3) || !near(stats.Median, 0.909) || !near(stats.Lowest, 0) ||
		!near(stats.Highest, 1) || !near(stats.MaxScore, 10) || stats.Histogram != [10]int{0: 1, 9: 2} {
		t.Fatalf("statistics: %+v", stats)
	}
	missed, blank, count := 0, 0, 0
	for _, q := range stats.Questions {
		count += q.Count
		blank += q.Blank
		if q.Right+q.Wrong+q.Blank != q.Count || q.Partial != 0 || math.Abs(q.Credit-float64(q.Right)/float64(q.Count)) > 0.001 ||
			q.Correlation != nil && *q.Correlation <= 0 || len(q.Tally) < 4 || q.Level == nil {
			t.Errorf("question: %+v", q)
		}
		chosenRight, chosenWrong := 0, 0
		for _, row := range q.Tally {
			if row.Correct {
				chosenRight = max(chosenRight, row.Count)
			} else {
				chosenWrong += row.Count
			}
		}
		if chosenRight < q.Right || (chosenWrong > 0) != (q.Wrong > 0) {
			t.Errorf("tally: %+v", q)
		}
		if q.Wrong == 1 {
			missed++
			if q.Prompt != missedPrompt {
				t.Errorf("wrong question missed: %q, want %q", q.Prompt, missedPrompt)
			}
		}
	}
	if missed != 1 || blank != 11 || count != 33 {
		t.Errorf("%d wrong and %d blank of %d answers", missed, blank, count)
	}

	// An attempt whose essay is not graded yet has no score.
	a.exec(`alter table public.attempts drop constraint if exists attempts_check1`)
	a.exec(`update public.attempts set score = null where learner_name = 'Chi'`)
	owner.call("GET", path, "", 200, &stats)
	if stats.Attempts != 3 || stats.Ungraded != 1 || !near(stats.Lowest, 0.909) || stats.Histogram != [10]int{9: 2} {
		t.Errorf("ungraded: %+v", stats)
	}

	learner, other := a.browser(), a.browser()
	learner.signIn("learner")
	other.signIn("lecturer")
	running.fail("GET", path, "", errNotSignedIn)
	learner.fail("GET", path, "", errLecturerOnly)
	other.fail("GET", path, "", errExamNotFound)
	owner.fail("GET", "/api/manage/exams/x/statistics", "", errExamNotFound)
}

func TestTally(t *testing.T) {
	statements := questionContent{Statements: []option{{"a", "1"}, {"b", "2"}}}
	rows, err := tally("true_false", statements, answerKey{Statements: map[string]bool{"a": true, "b": false}}, []countedAnswer{
		{answer{Statements: map[string]bool{"a": true, "b": true}}, 2}, {answer{Statements: map[string]bool{"b": false}}, 3}})
	if err != nil || len(rows) != 2 || rows[0] != (tallyRow{"1", true, 2}) || rows[1] != (tallyRow{"2", false, 3}) {
		t.Errorf("true/false: %+v %v", rows, err)
	}
	rows, err = tally("numeric", questionContent{}, answerKey{Value: "1.5"}, []countedAnswer{
		{answer{Text: "1,5"}, 1}, {answer{Text: "1.5"}, 1}, {answer{Text: "3"}, 5}})
	if err != nil || len(rows) != 2 || rows[0] != (tallyRow{"1.5", true, 2}) || rows[1] != (tallyRow{"3", false, 5}) {
		t.Errorf("numeric: %+v %v", rows, err)
	}
	places := 3
	rows, err = tally("numeric", questionContent{Exact: true, Decimals: &places}, answerKey{Value: "1.41421"}, []countedAnswer{
		{answer{Text: "1.41421"}, 1}})
	if err != nil || len(rows) != 2 || rows[0] != (tallyRow{"1.414", true, 0}) || rows[1] != (tallyRow{"1.41421", false, 1}) {
		t.Errorf("nobody was right: %+v %v", rows, err)
	}
	if rows, err := tally("essay", questionContent{}, answerKey{}, nil); err != nil || rows == nil || len(rows) != 0 {
		t.Errorf("unknown type: %+v %v", rows, err)
	}
}

func TestLearnerResult(t *testing.T) {
	a := newApp(t)
	owner := a.ownerOfSample()
	learner := a.browser()
	learner.signIn("learner")
	learner.start(sampleCode, `{}`)
	path := "/api/manage/attempts/" + a.text(`select id::text from public.attempts`) + "/result"
	owner.fail("GET", path, "", errNotSubmitted)
	questions := learner.open(sampleCode, client1, device1).Attempt.Questions
	learner.call("POST", "/api/exams/"+sampleCode+"/attempt/submit", saveBody(client1, 1, a.answers(questions)...), 200, nil)

	// The Lecturer sees everything that the learner does not see yet.
	a.exec(`update public.exams set show_score = 'after_close', show_answers = 'never',
		closes_at = now() + interval '1 hour' where code = $1`, sampleCode)
	var res result
	learner.call("GET", "/api/exams/"+sampleCode+"/attempt/result", "", 200, &res)
	if res.Score != nil || res.Questions != nil {
		t.Errorf("released too early: %+v", res)
	}
	owner.call("GET", path, "", 200, &res)
	if res.Score == nil || *res.Score != 10 || len(res.Questions) != 11 || res.Questions[0].Outcome != "right" {
		t.Errorf("for the Lecturer: %+v", res)
	}
	other := a.browser()
	other.signIn("lecturer")
	other.fail("GET", path, "", errAttemptNotFound)
	learner.fail("GET", path, "", errLecturerOnly)
	a.browser().fail("GET", path, "", errNotSignedIn)
}

func TestProgress(t *testing.T) {
	a := newApp(t)
	const path = "/api/me/progress"
	var got struct {
		Submitted, Seconds int
		Attempts           []progressAttempt
		Skills             []skill
	}
	b := a.browser()
	b.fail("GET", path, "", errNotSignedIn)
	b.signIn("learner")
	b.call("GET", path, "", 200, &got)
	if got.Submitted != 0 || got.Attempts == nil || got.Skills == nil {
		t.Errorf("nothing yet: %+v", got)
	}
	total := func() (count int, credit float64) {
		t.Helper()
		b.call("GET", path, "", 200, &got)
		for _, s := range got.Skills {
			count += s.Count
			credit += s.Credit * float64(s.Count)
		}
		return count, credit
	}
	a.exec(`update public.questions set status = 'archived' where id = (select question_id from public.question_keys
		join public.questions q on q.id = question_id where q.bank_id = $1::uuid and q.group_id is null
		  and q.type = 'multiple_choice' order by q.number limit 1)`, sampleBank) // leaves 11, so that both attempts get the same
	b.submit(sampleCode, "", true)
	b.submit(sampleCode, "", false, 1)
	a.browser().submit(sampleCode, "Khách", true)

	// Only the latest answer to each question counts.
	count, credit := total()
	if got.Submitted != 2 || len(got.Attempts) != 2 || got.Attempts[0].Score != 0 || got.Attempts[1].Score < 9 || count != 11 || credit < 9.99 || credit > 10.01 {
		t.Errorf("progress: %+v", got)
	}
	if got.Skills[0].Bank != "Ngân hàng mẫu" || got.Skills[0].Level == nil {
		t.Errorf("skills: %+v", got.Skills)
	}

	hide := func(score, answers, closes string) {
		a.exec(`update public.exams set show_score = $2, show_answers = $3, closes_at = now() + $4::text::interval where code = $1`,
			sampleCode, score, answers, closes)
	}
	hide("after_submit", "never", "1 hour")
	if count, _ := total(); count != 0 || len(got.Attempts) != 2 || got.Submitted != 2 {
		t.Errorf("hidden answers: %+v", got)
	}
	hide("after_close", "after_close", "1 hour")
	if count, _ := total(); count != 0 || len(got.Attempts) != 0 || got.Submitted != 2 {
		t.Errorf("hidden scores: %+v", got)
	}
	hide("after_close", "after_close", "-1 hour")
	if count, _ := total(); count != 11 || len(got.Attempts) != 2 {
		t.Errorf("released: %+v", got)
	}
	hide("after_close", "never", "-1 hour")
	if count, _ := total(); count != 0 || len(got.Attempts) != 2 {
		t.Errorf("never released: %+v", got)
	}
}
