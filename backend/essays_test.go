package main

import (
	"fmt"
	"strings"
	"sync"
	"testing"
)

type essayList struct {
	Essays []listedEssay
	Total  int
}

func TestEssays(t *testing.T) {
	a := newApp(t)
	lecturer := a.browser()
	lecturer.signIn("lecturer")
	essay := func(prompt string) string { return typedBody("essay", "active", prompt, `{"options":[]}`, `{}`) }
	lecturer.fail("POST", "/api/banks/"+lecturer.newBank("A")+"/questions", essay(" "), errIncomplete)
	a.onlyQuestions(lecturer, essay("Tả cây"), essay("Tả mưa"),
		typedBody("numeric", "active", "1+1", `{}`, `{"value":"2"}`))
	a.exec(`update public.exams set total_points = 10, email_scores = true where code = $1`, mixedCode)
	examID := a.text(`select id::text from public.exams where code = $1`, mixedCode)
	list := func(query string) (l essayList) {
		t.Helper()
		lecturer.call("GET", "/api/manage/exams/"+examID+"/essays"+query, "", 200, &l)
		return l
	}
	waiting := func() int {
		t.Helper()
		var l struct{ Exams []struct{ Ungraded int } }
		lecturer.call("GET", "/api/manage/exams", "", 200, &l)
		return l.Exams[0].Ungraded
	}

	b := a.browser()
	b.signIn("learner")
	a.pauseSummaries()
	b.start(mixedCode, `{}`)
	b.open(mixedCode, client1, device1)
	text := "Dòng một\n" + strings.Repeat("ấ", 9_000)
	attempt := moreTypesPath + "/attempt"
	b.fail("PUT", attempt, saveBody(client1, 1, change{1, &answer{Essay: strings.Repeat("a", maxEssayLength+1)}, false}), errInvalidRequest)
	b.call("PUT", attempt, saveBody(client1, 1, change{1, &answer{Essay: text}, false}, change{2, &answer{Essay: " \n"}, false}), 200, nil)
	if l := list(""); l.Total != 0 {
		t.Errorf("a running attempt is listed: %+v", l)
	}
	b.call("POST", attempt+"/submit", saveBody(client1, 2, change{3, &answer{Text: "2"}, false}), 200, nil)

	// No total before the essay is scored. The blank essay needs no scoring.
	var res result
	b.call("GET", attempt+"/result", "", 200, &res)
	if res.Score != nil || res.Ungraded != 1 || res.Unanswered != 1 {
		t.Fatalf("result: %+v", res)
	}
	for i, want := range []string{"ungraded", "blank", "right"} {
		if q := res.Questions[i]; q.Outcome != want || (q.Score == nil) != (want == "ungraded") {
			t.Errorf("question %d: %+v", i+1, q.QuestionResult)
		}
	}
	if past := b.past().Attempts[0]; past.Score != nil || past.Ungraded != 1 {
		t.Errorf("past attempt: %+v", past)
	}
	if got := lecturer.attempts(examID, "").Attempts[0]; got.Score != nil || got.SubmittedAt == nil {
		t.Errorf("listed attempt: %+v", got)
	}
	a.wantEmails()
	if got := b.study(); got.Streak != 1 || got.Attempts != 1 {
		t.Errorf("an attempt that waits for a score is a study day: %+v", got)
	}

	// A new key for another question scores that one again, and leaves the total empty.
	number := res.Questions[2].Number
	q := lecturer.question(number)
	q.Answer = []byte(`{"value":"3"}`)
	if saved := lecturer.save(q); saved.Regraded != 1 {
		t.Errorf("saved: %+v", saved)
	}
	b.call("GET", attempt+"/result", "", 200, &res)
	if res.Score != nil || res.Questions[2].Outcome != "wrong" {
		t.Errorf("after a new key: %+v", res)
	}
	q = lecturer.question(number)
	q.Answer = []byte(`{"value":"2"}`)
	lecturer.save(q)

	l := list("")
	if l.Total != 1 || waiting() != 1 {
		t.Fatalf("list: %+v", l)
	}
	e := l.Essays[0]
	if e.Essay != text || e.Prompt != "Tả cây" || e.Points != 1 || e.Score != nil || e.Position != 1 {
		t.Errorf("essay: %+v", e)
	}
	path := "/api/manage/attempts/" + e.AttemptID + "/essays/"
	for _, body := range []string{`{"score":-0.1}`, `{"score":1.01}`, `{}`} {
		lecturer.fail("PUT", path+"1", body, errInvalidGrade)
	}
	lecturer.fail("PUT", path+"1", `{"score":1,"comment":"`+strings.Repeat("á", 2001)+`"}`, errInvalidRequest)
	for _, position := range []string{"2", "3", "4", "0", "x", "99999999999"} { // blank, another type, missing
		lecturer.fail("PUT", path+position, `{"score":1}`, errEssayNotFound)
	}
	stranger := a.browser()
	stranger.fail("PUT", path+"1", `{"score":1}`, errNotSignedIn)
	b.fail("PUT", path+"1", `{"score":1}`, errLecturerOnly)
	stranger.signIn("lecturer")
	stranger.fail("PUT", path+"1", `{"score":1}`, errAttemptNotFound)
	stranger.fail("GET", "/api/manage/exams/"+examID+"/essays", "", errExamNotFound)

	lecturer.call("PUT", path+"1", `{"score":0.5,"comment":" Khá "}`, 200, nil)
	b.call("GET", attempt+"/result", "", 200, &res)
	if res.Score == nil || *res.Score != 5 || res.Ungraded != 0 { // (0.5 + 0 + 1) / 3 of 10
		t.Fatalf("graded: %+v", res)
	}
	if q := res.Questions[0]; q.Outcome != "partial" || *q.Score != 0.5 || q.Comment != "Khá" {
		t.Errorf("graded question: %+v", q.QuestionResult)
	}
	a.wantEmails("Bạn được 5/10 điểm")
	if l := list(""); l.Total != 0 || waiting() != 0 {
		t.Errorf("still waiting: %+v", l)
	}

	// The score can be changed later, without a second email.
	if l := list("?graded=true"); l.Total != 1 || *l.Essays[0].Score != 0.5 || l.Essays[0].Comment != "Khá" {
		t.Errorf("graded list: %+v", l)
	}
	lecturer.call("PUT", path+"1", `{"score":1}`, 200, nil)
	b.call("GET", attempt+"/result", "", 200, &res)
	if *res.Score != 6.67 || res.Questions[0].Outcome != "right" {
		t.Errorf("changed: %+v", res)
	}
	a.wantEmails()
}

// The email is due from the moment the score is there, not from the moment the attempt was submitted.
func TestEssayEmailAfterDays(t *testing.T) {
	a := newApp(t)
	lecturer := a.browser()
	lecturer.signIn("lecturer")
	a.onlyQuestions(lecturer, typedBody("essay", "active", "Tả cây", `{}`, `{}`))
	b := a.browser()
	b.signIn("learner")
	a.pauseSummaries()
	b.start(mixedCode, `{}`)
	b.open(mixedCode, client1, device1)
	b.call("POST", moreTypesPath+"/attempt/submit", saveBody(client1, 1, change{1, &answer{Essay: "a"}, false}), 200, nil)
	a.exec(`update public.attempts set started_at = now() - interval '9 days', submitted_at = now() - interval '9 days'`)
	a.wantEmails()
	lecturer.call("PUT", "/api/manage/attempts/"+a.text(`select id::text from public.attempts`)+"/essays/1", `{"score":1}`, 200, nil)
	a.wantEmails("Bạn được 1/1 điểm")
}

func TestEssayModes(t *testing.T) {
	a := newApp(t)
	lecturer := a.browser()
	lecturer.signIn("lecturer")
	bank := a.onlyQuestions(lecturer, typedBody("essay", "active", "Tả cây", `{}`, `{}`))
	settings := newSettings()
	settings.PackageID = a.text(`select id::text from public.packages where bank_id = $1::uuid`, bank)
	seconds := 30
	settings.Mode, settings.QuestionSeconds = "arena", &seconds
	lecturer.fail("POST", "/api/manage/exams", toJSON(settings), errEssayInArena)

	// Practice shows the model answer at once and the score later.
	one := 1
	settings.Mode, settings.QuestionSeconds = "practice", nil
	settings.Display, settings.QuestionsPerPage = "paged", &one
	var saved struct{ ID string }
	lecturer.call("POST", "/api/manage/exams", toJSON(settings), 200, &saved)
	code := lecturer.exam(saved.ID).Code
	b := a.browser()
	b.start(code, `{"name":"An"}`)
	b.open(code, client1, device1)
	var locked struct {
		Question  question
		Submitted bool
	}
	b.call("POST", "/api/exams/"+code+"/attempt/lock", `{"clientId":"`+client1+`","position":1,"answer":{"essay":"Cây xanh"}}`, 200, &locked)
	if !locked.Submitted || locked.Question.Outcome != "ungraded" || locked.Question.Score != nil {
		t.Errorf("locked: %+v", locked)
	}
	b.fail("POST", "/api/exams/"+code+"/attempt/retry", "", errInvalidRequest) // nothing is wrong yet
}

// Essays are scored by a Lecturer, so a learner cannot review them alone.
func TestEssayIsNotReviewed(t *testing.T) {
	a := newApp(t)
	lecturer := a.browser()
	lecturer.signIn("lecturer")
	a.onlyQuestions(lecturer, typedBody("essay", "active", "Tả cây", `{}`, `{}`), typedBody("numeric", "active", "1+1", `{}`, `{"value":"2"}`))
	b := a.browser()
	b.signIn("learner")
	b.submit(mixedCode, "", true)
	a.later(1)
	if due := b.due(); len(due) != 1 || due[0].Type != "numeric" {
		t.Errorf("due: %+v", due)
	}
}

// Whichever of two essays is saved last sees the score of the other one and writes the total.
func TestGradeEssaysTogether(t *testing.T) {
	a := newApp(t)
	lecturer := a.browser()
	lecturer.signIn("lecturer")
	a.onlyQuestions(lecturer, typedBody("essay", "active", "Tả cây", `{}`, `{}`), typedBody("essay", "active", "Tả mưa", `{}`, `{}`))
	b := a.browser()
	b.start(mixedCode, `{"name":"An"}`)
	b.open(mixedCode, client1, device1)
	b.call("POST", moreTypesPath+"/attempt/submit",
		saveBody(client1, 1, change{1, &answer{Essay: "a"}, false}, change{2, &answer{Essay: "b"}, false}), 200, nil)
	id := a.text(`select id::text from public.attempts`)
	for range 20 {
		a.exec(`update public.attempts set score = null, graded_at = null`)
		a.exec(`update public.attempt_questions set score = null`)
		var wg sync.WaitGroup
		for position := 1; position <= 2; position++ {
			wg.Go(func() {
				lecturer.call("PUT", fmt.Sprintf("/api/manage/attempts/%s/essays/%d", id, position), `{"score":1}`, 200, nil)
			})
		}
		wg.Wait()
		if got := a.text(`select coalesce(score::float8::text, 'none') from public.attempts`); got != "2" {
			t.Fatalf("total: %s", got)
		}
	}
}
