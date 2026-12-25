package main

import (
	"fmt"
	"strings"
	"testing"
)

func (b browser) past() (list struct {
	Attempts []pastAttempt
	Total    int
}) {
	b.Helper()
	b.call("GET", "/api/attempts", "", 200, &list)
	return list
}

func TestPastAttempts(t *testing.T) {
	a := newApp(t)
	const path = "/api/exams/" + sampleCode
	b := a.browser()
	b.fail("GET", "/api/attempts", "", errNotSignedIn)
	b.signIn("learner")
	b.start(sampleCode, `{}`)
	if got := b.past(); got.Total != 0 || got.Attempts == nil {
		t.Errorf("unsubmitted attempt is listed: %+v", got)
	}
	paper := b.open(sampleCode, client1, device1)
	b.call("POST", path+"/attempt/submit", saveBody(client1, 1, a.answers(paper.Attempt.Questions)...), 200, nil)
	b.start(sampleCode, `{}`)
	a.exec(`update public.attempts set started_at = now() - interval '2 hours' where submitted_at is null`)
	list := b.past()
	if list.Total != 2 || *list.Attempts[0].Score != 0 || *list.Attempts[1].Score != 10 {
		t.Fatalf("past attempts: %+v", list)
	}

	// Each one opens its own result, and only for its account.
	var res result
	old := "/api/attempts/" + list.Attempts[1].ID
	b.call("GET", old+"/result", "", 200, &res)
	if *res.Score != 10 || res.Code != sampleCode || res.Title != list.Attempts[1].Title || res.Guest || len(res.Questions) != 11 {
		t.Errorf("result: %+v", res)
	}
	b.fail("GET", "/api/attempts/x/result", "", errAttemptNotFound)
	guest, stranger := a.browser(), a.browser()
	guest.fail("GET", old+"/result", "", errNotSignedIn)
	guest.fail("POST", old+"/feedback", `{"message":"a"}`, errNotSignedIn)
	stranger.signIn("lecturer")
	stranger.fail("GET", old+"/result", "", errAttemptNotFound)
	stranger.fail("POST", old+"/feedback", `{"message":"a"}`, errAttemptNotFound)
	if got := stranger.past(); got.Total != 0 {
		t.Errorf("a stranger sees %+v", got)
	}

	// The list keeps a score hidden as long as the result does.
	a.exec(`update public.exams set show_score = 'after_close', show_answers = 'after_close',
		closes_at = now() + interval '1 hour' where code = $1`, sampleCode)
	if got := b.past().Attempts[1]; got.Score != nil || got.ClosesAt == nil {
		t.Errorf("released too early: %+v", got)
	}
	a.exec(`update public.exams set closes_at = now() - interval '1 minute' where code = $1`, sampleCode)
	if got := b.past().Attempts[1]; got.Score == nil {
		t.Errorf("not released: %+v", got)
	}
}

func TestFeedback(t *testing.T) {
	a := newApp(t)
	const path = "/api/exams/" + sampleCode + "/attempt"
	b := a.browser()
	b.fail("POST", path+"/feedback", `{"message":"a"}`, errNoAttempt)
	b.start(sampleCode, `{"name":"An"}`)
	b.open(sampleCode, client1, device1)
	b.fail("POST", path+"/feedback", `{"message":"a"}`, errNotSubmitted)
	b.call("POST", path+"/submit", saveBody(client1, 1), 200, nil)
	for _, body := range []string{`{"message":" \n"}`, `{"message":"a\u0000"}`, `{"message":"a","position":12}`,
		fmt.Sprintf(`{"message":%q}`, strings.Repeat("ă", 2001))} {
		b.fail("POST", path+"/feedback", body, errInvalidRequest)
	}
	b.call("POST", path+"/feedback", fmt.Sprintf(`{"message":%q}`, strings.Repeat("ă", 2000)), 200, nil)
	b.call("POST", path+"/feedback", `{"message":" Câu này sai đáp án ","position":11}`, 200, nil)

	owner := a.ownerOfSample()
	var exams struct {
		Exams []struct {
			ID, Code     string
			AttemptCount int
			NewFeedback  int
		}
	}
	unread := func() (id string, count int) {
		owner.call("GET", "/api/manage/exams", "", 200, &exams)
		for _, e := range exams.Exams {
			if e.Code == sampleCode {
				if e.AttemptCount != 1 {
					t.Errorf("attempts: %d", e.AttemptCount)
				}
				return e.ID, e.NewFeedback
			}
		}
		return "", 0
	}
	id, count := unread()
	var list struct {
		Feedback []listedFeedback
		Total    int
	}
	inbox := "/api/manage/exams/" + id + "/feedback"
	owner.call("GET", inbox, "", 200, &list)
	if count != 2 || list.Total != 2 {
		t.Fatalf("%d unread, %+v", count, list)
	}
	first := list.Feedback[0]
	if first.Message != "Câu này sai đáp án" || first.LearnerName != "An" || first.Email != nil || first.Read ||
		*first.Position != 11 || first.Number == nil || list.Feedback[1].Position != nil || list.Feedback[1].Number != nil {
		t.Errorf("feedback: %+v", list)
	}

	mark := "/api/manage/feedback/" + first.ID
	owner.call("PUT", mark, `{"read":true}`, 200, nil)
	if _, count := unread(); count != 1 {
		t.Errorf("%d unread after reading one", count)
	}
	owner.call("GET", inbox, "", 200, &list)
	if last := list.Feedback[1]; last.ID != first.ID || !last.Read {
		t.Errorf("read feedback is not last: %+v", list)
	}
	owner.call("PUT", mark, `{"read":false}`, 200, nil)
	if _, count := unread(); count != 2 {
		t.Errorf("%d unread after undoing", count)
	}

	learner, other := a.browser(), a.browser()
	learner.signIn("learner")
	other.signIn("lecturer")
	b.fail("GET", inbox, "", errNotSignedIn)
	learner.fail("GET", inbox, "", errLecturerOnly)
	learner.fail("PUT", mark, `{"read":true}`, errLecturerOnly)
	other.fail("GET", inbox, "", errExamNotFound)
	other.fail("PUT", mark, `{"read":true}`, errFeedbackNotFound)

	for range maxFeedback - 2 {
		b.call("POST", path+"/feedback", `{"message":"a"}`, 200, nil)
	}
	b.fail("POST", path+"/feedback", `{"message":"a"}`, errTooMuchFeedback)
}
