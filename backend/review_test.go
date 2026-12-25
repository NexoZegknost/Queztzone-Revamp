package main

import (
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"
)

type study struct {
	Due, Scheduled, Streak, BestStreak int
	Attempts, Reviews, Mastered        int
	NextOn                             *string
	Today                              string
	Days                               []string
}

func (b browser) study() (got study) {
	b.Helper()
	b.call("GET", "/api/me/study", "", 200, &got)
	return got
}

type reviewed struct {
	Question reviewQuestion
	NextOn   *string
}

func (b browser) due() (questions []reviewQuestion) {
	b.Helper()
	var got struct{ Questions []reviewQuestion }
	raw := b.call("GET", "/api/me/review", "", 200, &got)
	if strings.Contains(raw, `"key"`) || strings.Contains(raw, "explanation") {
		b.Fatalf("answers are sent before the review: %s", raw)
	}
	return got.Questions
}

// later moves everything the learner did n days into the past.
func (a app) later(n int) {
	a.Helper()
	a.exec(`update public.attempts set started_at = started_at - make_interval(days => $1::int),
		submitted_at = submitted_at - make_interval(days => $1::int)`, n)
	a.exec(`update public.reviews set due_on = due_on - $1::int, reviewed_at = reviewed_at - make_interval(days => $1::int)`, n)
	a.exec(`update public.study_days set day = day - 1000 - $1::int`, n) // in two steps, so that no two days meet
	a.exec(`update public.study_days set day = day + 1000`)
}

func TestReview(t *testing.T) {
	a := newApp(t)
	a.browser().fail("GET", "/api/me/review", "", errNotSignedIn)
	a.browser().fail("GET", "/api/me/study", "", errNotSignedIn)
	a.browser().fail("POST", "/api/me/review/1", `{}`, errNotSignedIn)
	b := a.browser()
	b.signIn("learner")
	if got := b.study(); got.Due != 0 || got.Streak != 0 || got.NextOn != nil || got.Days == nil || len(b.due()) != 0 {
		t.Fatalf("nothing done yet: %+v", got)
	}

	paper := b.submit(sampleCode, "", false, 1, 2)
	if got := b.study(); got.Due != 0 || got.Scheduled != 2 || got.Streak != 1 || got.Attempts != 1 || !slices.Equal(got.Days, []string{got.Today}) {
		t.Fatalf("wrong answers rest for a day: %+v", got)
	}
	a.later(1)
	questions := b.due()
	if len(questions) != 2 || !slices.ContainsFunc(paper[:2], func(q question) bool { return q.Prompt == questions[0].Prompt }) {
		t.Fatalf("due: %+v", questions)
	}
	first, second := questions[0], questions[1]
	path := fmt.Sprintf("/api/me/review/%d", first.Number)
	right := toJSON(map[string]any{"answer": a.answers([]question{first.question})[0].Answer})

	other := a.browser()
	other.signIn("lecturer")
	other.fail("POST", path, right, errNotDue)
	b.fail("POST", "/api/me/review/x", right, errNotDue)
	b.fail("POST", "/api/me/review/999999", right, errNotDue)

	// Right every time: 3, 7, 14, 30 days, then known for good.
	for i, days := range []int{3, 7, 14, 30, 0} {
		var got reviewed
		b.call("POST", path, right, 200, &got)
		if got.Question.Outcome != "right" || got.Question.Number != first.Number || len(got.Question.Key.Correct) == 0 || got.Question.Step != i+1 {
			t.Fatalf("review %d: %+v %+v", i, got.Question, got.Question.QuestionResult)
		}
		b.fail("POST", path, right, errNotDue) // a second click
		if days == 0 {
			if got.NextOn != nil {
				t.Errorf("known question comes back on %s", *got.NextOn)
			}
			break
		}
		today, _ := time.Parse(time.DateOnly, b.study().Today)
		if want := today.AddDate(0, 0, days).Format(time.DateOnly); got.NextOn == nil || *got.NextOn != want {
			t.Fatalf("review %d: next on %v, want %s", i, got.NextOn, want)
		}
		a.later(days - 1)
		b.fail("POST", path, right, errNotDue)
		a.later(1)
	}
	if got := b.study(); got.Reviews != 5 || got.Mastered != 1 || got.Due != 1 || got.Scheduled != 0 {
		t.Errorf("after five reviews: %+v", got)
	}

	// A blank answer starts the other question again tomorrow.
	var got reviewed
	b.call("POST", fmt.Sprintf("/api/me/review/%d", second.Number), `{"answer":null}`, 200, &got)
	if got.Question.Outcome != "blank" || got.Question.Step != 0 || got.NextOn == nil {
		t.Errorf("blank: %+v", got)
	}
	// So does a new wrong answer in a test to a question that was known.
	everything := []int{}
	for _, q := range paper {
		everything = append(everything, q.Position)
	}
	b.submit(sampleCode, "", false, everything...)
	a.later(1)
	if again := b.study().Due; again < len(paper) {
		t.Errorf("due after missing everything: %d", again)
	}
}

func TestReviewOtherTypes(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.signIn("learner")
	b.submit("EX-MAUBAD234567", "", true)
	a.later(1)
	seen := map[string]bool{}
	for _, q := range b.due() {
		var key answerKey
		if err := a.db.QueryRow(t.Context(), `select k.answer from public.question_keys k join public.questions q on q.id = k.question_id
			where q.number = $1 and q.status = 'active'`, q.Number).Scan(&key); err != nil {
			t.Fatal(err)
		}
		given, want := answer{Text: key.Value}, "right"
		if q.Type == "true_false" { // one statement of several
			for id, value := range key.Statements {
				given.Statements, want = map[string]bool{id: value}, "partial"
			}
		} else if q.Type != "numeric" {
			continue
		} else if places := q.Content.Decimals; places != nil {
			value, _, _ := parseNumber(key.Value)
			given.Text = roundTo(value, *places).FloatString(*places)
		}
		var got reviewed
		b.call("POST", fmt.Sprintf("/api/me/review/%d", q.Number), toJSON(map[string]any{"answer": given}), 200, &got)
		if got.Question.Outcome != want || (got.Question.Step == 1) != (want == "right") {
			t.Errorf("%s: %+v %+v", q.Type, got.Question, got.Question.QuestionResult)
		}
		seen[q.Type] = true
	}
	if len(seen) != 2 {
		t.Errorf("types reviewed: %v", seen)
	}
}

func TestReviewFillMatchOrder(t *testing.T) {
	a := newApp(t)
	lecturer := a.browser()
	lecturer.signIn("lecturer")
	a.onlyQuestions(lecturer,
		typedBody("fill_blank", "active", twoBlanks, blankContent, blankAnswer),
		typedBody("matching", "active", "Nối", matchContent, matchAnswer),
		typedBody("ordering", "active", "Xếp", orderContent, orderAnswer),
		typedBody("ordering", "active", "Xếp lại", orderContent, orderAnswer))
	b := a.browser()
	b.signIn("learner")
	b.submit(mixedCode, "", true)
	a.later(1)
	questions := b.due() // also checks that no key is sent
	if len(questions) != 4 {
		t.Fatalf("due: %+v", questions)
	}
	if order := questions[2].Content.Items; order[0].ID == "i7" {
		t.Errorf("the order gives the answer away: %+v", order)
	}
	for i, c := range []struct{ answer, want string }{
		{`{"blanks":{"1":"hà nội","2":"1945"}}`, "right"},
		{matchAnswer, "right"},
		{orderAnswer, "right"},
		{`{"order":["i7","i5","i3"]}`, "partial"},
	} {
		var got reviewed
		b.call("POST", fmt.Sprintf("/api/me/review/%d", questions[i].Number), `{"answer":`+c.answer+`}`, 200, &got)
		if got.Question.Outcome != c.want {
			t.Errorf("%s: %+v", questions[i].Type, got.Question.QuestionResult)
		}
	}
}

// Someone who just saw the answers and practises on the wrong ones still has to review them.
func TestReviewAfterRetry(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.signIn("learner")
	b.submit(practiceCode, "", false, 1)
	b.call("POST", "/api/exams/"+practiceCode+"/attempt/retry", "", 200, nil)
	again := b.open(practiceCode, client1, device1).Attempt.Questions
	b.call("POST", "/api/exams/"+practiceCode+"/attempt/submit", saveBody(client1, 1, a.answers(again)...), 200, nil)
	if got := b.study(); got.Scheduled != 1 || got.Attempts != 1 {
		t.Errorf("after the retry: %+v", got)
	}
}

func TestReviewKeepsHiddenAnswers(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.signIn("learner")
	b.submit(sampleCode, "", false, 1)
	a.later(1)
	number := b.due()[0].Number
	path := fmt.Sprintf("/api/me/review/%d", number)
	hidden := func(when string) {
		t.Helper()
		if got := b.study(); got.Due != 0 || got.Scheduled != 0 || len(b.due()) != 0 {
			t.Errorf("%s: %+v", when, got)
		}
		b.fail("POST", path, `{}`, errNotDue)
	}
	a.exec(`update public.exams set show_answers = 'never' where code = $1`, sampleCode)
	hidden("never released")
	a.exec(`update public.exams set show_answers = 'after_close', closes_at = now() + interval '1 day' where code = $1`, sampleCode)
	hidden("not closed yet")
	a.exec(`update public.exams set opens_at = null, closes_at = now() - interval '1 minute' where code = $1`, sampleCode)
	if len(b.due()) != 1 {
		t.Error("released answers are not reviewed")
	}
	access := a.text(`select access from public.exams where code = $1`, sampleCode)
	a.exec(`update public.exams set access = 'private', hidden_reason = 'x' where code = $1`, sampleCode)
	hidden("hidden by an admin")
	a.exec(`update public.exams set access = $2, hidden_reason = null where code = $1`, sampleCode, access)
	// A question reviewed before is taken away as well.
	b.call("POST", path, `{}`, 200, nil)
	a.later(1)
	a.exec(`update public.exams set show_answers = 'never' where code = $1`, sampleCode)
	hidden("hidden again")
	if got := b.study(); got.Reviews != 1 || got.Streak != 2 {
		t.Errorf("study days are kept: %+v", got)
	}
}

func TestStudyDays(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.signIn("learner")
	b.submit(sampleCode, "", true)
	if got := b.study(); got.Streak != 0 || got.Attempts != 0 {
		t.Errorf("a blank attempt is not a study day: %+v", got)
	}
	b.submit(sampleCode, "", false)
	b.submit(sampleCode, "", false)
	a.browser().submit(sampleCode, "Khách", false)
	a.exec(`delete from public.exams where code = $1`, sampleCode)
	if got := b.study(); got.Streak != 1 || got.Attempts != 2 {
		t.Errorf("after the test was deleted: %+v", got)
	}
}

func TestStreaks(t *testing.T) {
	today := time.Date(2027, 3, 2, 0, 0, 0, 0, time.UTC)
	for _, c := range []struct {
		ago           []int
		current, best int
	}{
		{nil, 0, 0},
		{[]int{0}, 1, 1},
		{[]int{3, 2, 1}, 3, 3},
		{[]int{9, 8, 7, 6, 2}, 0, 4},
		{[]int{9, 8, 7, 1, 0}, 2, 3},
	} {
		var days []time.Time
		for _, n := range c.ago {
			days = append(days, today.AddDate(0, 0, -n))
		}
		if current, best := streaks(days, today); current != c.current || best != c.best {
			t.Errorf("%v: %d %d", c.ago, current, best)
		}
	}
}
