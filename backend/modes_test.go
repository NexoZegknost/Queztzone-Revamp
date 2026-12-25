package main

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

const (
	practiceCode = "PR-MAULUYEN2345"
	arenaCode    = "CT-MAUDAU234567"
)

type locked struct {
	Question  question
	Submitted bool
}

func lockBody(client string, position int, a *answer) string {
	return fmt.Sprintf(`{"clientId":%q,"position":%d,"answer":%s}`, client, position, toJSON(a))
}

func TestPractice(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	const path = "/api/exams/" + practiceCode
	b.start(practiceCode, `{"name":"An"}`)
	raw := b.call("POST", path+"/attempt/open", `{"clientId":"`+client1+`","deviceId":"`+device1+`"}`, 200, nil)
	if strings.Contains(raw, `"key"`) || strings.Contains(raw, "explanation") {
		t.Fatalf("open leaks answers: %s", raw)
	}
	questions := b.open(practiceCode, client1, device1).Attempt.Questions
	answers := a.answers(questions, 1, 2)

	var got locked
	b.fail("POST", path+"/attempt/lock", lockBody(client2, 1, answers[0].Answer), errOtherDevice)
	b.fail("POST", path+"/attempt/lock", lockBody(client1, 99, answers[0].Answer), errInvalidRequest)
	b.fail("POST", path+"/attempt/next", `{"clientId":"`+client1+`"}`, errInvalidRequest)
	b.call("POST", path+"/attempt/lock", lockBody(client1, 1, answers[0].Answer), 200, &got)
	if got.Question.Outcome != "wrong" || len(got.Question.Key.Correct) == 0 || got.Submitted {
		t.Fatalf("wrong answer: %+v", got)
	}
	// Once the answer is shown it cannot change, neither by locking again nor by saving.
	right := &answer{Selected: got.Question.Key.Correct}
	b.call("POST", path+"/attempt/lock", lockBody(client1, 1, right), 200, &got)
	if got.Question.Outcome != "wrong" {
		t.Errorf("locked twice: %+v", got.Question)
	}
	b.call("PUT", path+"/attempt", saveBody(client1, 1, change{1, right, true}), 200, nil)
	reopened := b.open(practiceCode, client1, device1).Attempt.Questions
	if q := reopened[0]; q.Outcome != "wrong" || !q.Marked || reopened[1].QuestionResult != nil {
		t.Errorf("reopened: %+v %+v", q, reopened[1])
	}

	for i, c := range answers[1:] {
		got = locked{}
		b.call("POST", path+"/attempt/lock", lockBody(client1, c.Position, c.Answer), 200, &got)
		if want := i == len(answers)-2; got.Submitted != want {
			t.Fatalf("question %d: submitted %v", c.Position, got.Submitted)
		}
	}
	var res result
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.Score != 8.18 || res.Questions[1].Outcome != "wrong" || res.Questions[2].Outcome != "right" { // 9 of 11
		t.Errorf("result: %v %+v", *res.Score, res.Questions[2].QuestionResult)
	}

	// Practice again on the two wrong ones, until none is left. A second click opens the same attempt.
	a.exec(`insert into public.attempt_starts (ip) select '127.0.0.1' from generate_series(1, $1::int)`, maxStartsPerDay-1)
	b.fail("POST", path+"/attempt/retry", "", errTooManyStarts) // the first attempt counts too
	a.exec(`delete from public.attempt_starts`)
	b.call("POST", path+"/attempt/retry", "", 200, nil)
	b.call("POST", path+"/attempt/retry", "", 200, nil)
	again := b.open(practiceCode, client1, device1).Attempt
	if len(again.Questions) != 2 || again.LearnerName != "An" || again.ResumeCode == nil ||
		again.Questions[0].Prompt != questions[0].Prompt || again.Questions[1].Prompt != questions[1].Prompt {
		t.Fatalf("retry: %+v", again)
	}
	b.call("POST", path+"/attempt/submit", saveBody(client1, 1, a.answers(again.Questions)...), 200, nil)
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.Score != 10 {
		t.Errorf("retry score: %v", *res.Score)
	}
	b.fail("POST", path+"/attempt/retry", "", errInvalidRequest)
	b.fail("GET", path+"/leaderboard", "", errNotFound)
}

func TestRetryNeedsOpenExam(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	const path = "/api/exams/" + practiceCode
	b.start(practiceCode, `{"name":"An"}`)
	b.open(practiceCode, client1, device1)
	b.call("POST", path+"/attempt/submit", saveBody(client1, 1), 200, nil)
	a.exec(`update public.exams set access = 'private' where code = $1`, practiceCode)
	b.fail("POST", path+"/attempt/retry", "", errClosed)
	a.exec(`update public.exams set access = 'public', closes_at = now() where code = $1`, practiceCode)
	b.fail("POST", path+"/attempt/retry", "", errClosed)
}

func TestArena(t *testing.T) {
	a := newApp(t)
	const path = "/api/exams/" + arenaCode
	a.exec(`update public.package_parts set type = 'multiple_choice', draw = 'random', draw_count = 4, points = 1
		where package_id = '5a3b1c00-0000-4000-8000-000000000007' and position = 1`)
	a.exec(`delete from public.package_parts where package_id = '5a3b1c00-0000-4000-8000-000000000007' and position > 1`)
	a.browser().fail("POST", path+"/attempts", `{"name":"An"}`, errSignIn)

	b := a.browser()
	b.signIn("learner")
	b.start(arenaCode, `{}`)
	if first := b.open(arenaCode, client1, device1).Attempt; len(first.Questions) != 0 || len(first.Groups) != 0 {
		t.Fatalf("questions are shown before their clock runs: %+v", first)
	}
	b.fail("POST", path+"/attempt/lock", lockBody(client1, 1, nil), errInvalidRequest)
	b.fail("GET", path+"/leaderboard", "", errNotSubmitted)

	next := func() question {
		t.Helper()
		var got openQuestion
		b.call("POST", path+"/attempt/next", `{"clientId":"`+client1+`"}`, 200, &got)
		return got.Question
	}
	ago := func(position, seconds int) {
		a.exec(`update public.attempt_questions set opened_at = now() - make_interval(secs => $2::int) where position = $1`, position, seconds)
	}
	lock := func(position int, answer *answer) (got locked) {
		t.Helper()
		b.call("POST", path+"/attempt/lock", lockBody(client1, position, answer), 200, &got)
		return got
	}
	near := func(got, want float64) bool { return got > want-2 && got < want+2 } // the test itself takes time

	q := next()
	if q.Position != 1 || q.Points != 250 || *q.SecondsLeft < 55 || q.QuestionResult != nil {
		t.Fatalf("first question: %+v", q)
	}
	ago(1, 30)
	if again := next(); again.Position != 1 || *again.SecondsLeft > 30 {
		t.Errorf("reloading gives time back: %+v", again)
	}
	if got := lock(1, a.answers([]question{q})[0].Answer).Question; got.Outcome != "right" || !near(*got.Score, 187.5) {
		t.Errorf("right after 30 of 60 seconds: %+v", got.QuestionResult)
	}
	q = next()
	if got := lock(2, a.answers([]question{q}, 2)[0].Answer).Question; got.Outcome != "wrong" || *got.Score != 0 {
		t.Errorf("wrong: %+v", got.QuestionResult)
	}
	q = next()
	ago(3, 63)
	if got := lock(3, a.answers([]question{q})[0].Answer).Question; got.Outcome != "blank" || got.Answer != nil || *got.Score != 0 {
		t.Errorf("too late: %+v", got)
	}
	q = next()
	ago(4, 61) // late, but within the 2 seconds for the network
	last := lock(4, a.answers([]question{q})[0].Answer)
	if !last.Submitted || last.Question.Outcome != "right" || !near(*last.Question.Score, 125) {
		t.Errorf("last question: %+v", last)
	}
	var res result
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if !near(*res.Score, 312.5) || res.DurationSeconds < 150 || res.DurationSeconds > 152 { // 30 + 0 + 60 + 60
		t.Errorf("result: %v in %d s", *res.Score, res.DurationSeconds)
	}
	b.fail("POST", path+"/attempts", `{}`, errAttemptsUsed)
	b.fail("POST", path+"/attempt/retry", "", errInvalidRequest)

	// Regrading keeps the speed.
	a.exec(`update public.banks set owner_id = (select id from public.users where google_sub <> 'sample-lecturer')`)
	a.exec(`update public.users set role = 'lecturer'`)
	wrong := b.question(res.Questions[1].Number)
	wrong.Answer = []byte(toJSON(answerKey{Correct: res.Questions[1].Answer.Selected}))
	if saved := b.save(wrong); saved.Regraded != 1 {
		t.Fatalf("regraded: %+v", saved)
	}
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.Score < 550 || *res.Score > 565 {
		t.Errorf("regraded score: %v", *res.Score)
	}

	// Ties go to the faster one, then to the first to submit. Unsubmitted attempts are left out.
	a.exec(`insert into public.attempts (exam_id, mode, learner_name, submitted_at, max_score, score, duration_seconds, question_seconds)
		select e.id, 'arena', v.name, case when v.score is not null then now() end, 1000, v.score, v.seconds, 60
		from public.exams e, (values ('Bình', 900, 80), ('Chi', 900, 70), ('Dũng', null, null)) as v (name, score, seconds)
		where e.code = $1`, arenaCode)
	var board struct {
		Attempts []rankedAttempt
		Total    int
	}
	b.call("GET", path+"/leaderboard", "", 200, &board)
	names := []string{}
	for _, r := range board.Attempts {
		names = append(names, r.LearnerName)
	}
	if board.Total != 3 || !slices.Equal(names[:2], []string{"Chi", "Bình"}) || !board.Attempts[2].Mine || board.Attempts[2].Place != 3 {
		t.Errorf("leaderboard: %+v", board)
	}
	a.pauseSummaries()
	a.wantEmails(fmt.Sprintf("Bạn được %s/1000 điểm", emailPoints(board.Attempts[2].Score)))
	a.browser().fail("GET", path+"/leaderboard", "", errNoAttempt)
	owner := a.browser()
	owner.signIn("lecturer")
	a.exec(`update public.exams set owner_id = (select user_id from public.sessions order by expires_at desc limit 1) where code = $1`, arenaCode)
	owner.call("GET", path+"/leaderboard", "", 200, &board)
	if board.Total != 3 {
		t.Errorf("the owner sees: %+v", board)
	}
}

func TestArenaClosesWhileRunning(t *testing.T) {
	a := newApp(t)
	const path = "/api/exams/" + arenaCode
	b := a.browser()
	b.signIn("learner")
	b.start(arenaCode, `{}`)
	b.open(arenaCode, client1, device1)
	var got openQuestion
	b.call("POST", path+"/attempt/next", `{"clientId":"`+client1+`"}`, 200, &got)
	b.call("PUT", path+"/attempt", saveBody(client1, 1, change{1, &answer{Text: "4", Selected: []string{"x"}}, false}), 200, nil)
	a.exec(`update public.exams set closes_at = now() - interval '1 minute' where code = $1`, arenaCode)
	b.fail("POST", path+"/attempt/next", `{"clientId":"`+client1+`"}`, errSubmitted)
	var res result
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.Score != 0 || res.Questions[0].Outcome != "blank" { // an answer that was not locked does not count
		t.Errorf("result: %v %+v", *res.Score, res.Questions[0])
	}
}

func TestExamModes(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	const path = "/api/manage/exams"
	settings := newSettings()
	settings.Mode, settings.Display = "practice", "paged"
	one, thirty := 1, 30
	settings.QuestionsPerPage = &one
	var saved struct{ ID string }
	b.call("POST", path, toJSON(settings), 200, &saved)
	if code := b.exam(saved.ID).Code; !strings.HasPrefix(code, "PR-") || !fullCodePattern.MatchString(code) {
		t.Errorf("practice code: %s", code)
	}
	settings.Mode = "x"
	b.fail("PUT", path+"/"+saved.ID, toJSON(settings), errInvalidRequest)
	settings.Mode = "arena"
	b.fail("PUT", path+"/"+saved.ID, toJSON(settings), errInvalidRequest) // no seconds per question
	settings.QuestionSeconds, settings.MaxAttempts, settings.AllowGuests = &thirty, &one, false
	b.call("PUT", path+"/"+saved.ID, toJSON(settings), 200, nil)
	e := b.exam(saved.ID)
	if !strings.HasPrefix(e.Code, "CT-") || *e.QuestionSeconds != 30 {
		t.Errorf("arena: %+v", e)
	}
	learner := a.browser()
	learner.signIn("learner")
	learner.start(e.Code, `{}`)
	b.fail("PUT", path+"/"+saved.ID, toJSON(newSettings()), errModeFixed)
}

// The history of an account and feedback work the same in every mode.
func TestPastAttemptsOfModes(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.signIn("learner")
	for _, code := range []string{practiceCode, arenaCode} {
		b.start(code, `{}`)
		b.open(code, client1, device1)
		b.call("POST", "/api/exams/"+code+"/attempt/submit", saveBody(client1, 1), 200, nil)
		if code == practiceCode {
			b.call("POST", "/api/exams/"+code+"/attempt/retry", "", 200, nil)
			b.open(code, client1, device1)
			b.call("POST", "/api/exams/"+code+"/attempt/submit", saveBody(client1, 1), 200, nil)
		}
	}
	a.pauseSummaries()
	for _, sent := range a.wantEmails("Kết quả: Luyện tập mẫu", "Kết quả: Đấu trường mẫu") {
		if strings.Contains(sent, " lượt:") { // the retry is not reported
			t.Error(sent)
		}
	}
	a.wantEmails()
	list := b.past()
	if list.Total != 3 {
		t.Fatalf("past attempts: %+v", list)
	}
	for i, want := range []pastAttempt{{Mode: "arena"}, {Mode: "practice", Retry: true}, {Mode: "practice"}} {
		got := list.Attempts[i]
		var res result
		b.call("GET", "/api/attempts/"+got.ID+"/result", "", 200, &res)
		if got.Mode != want.Mode || got.Retry != want.Retry || got.Score == nil || res.Mode != want.Mode || res.Retry != want.Retry {
			t.Errorf("attempt %d: %+v, result: %s %v", i, got, res.Mode, res.Retry)
		}
		b.call("POST", "/api/attempts/"+got.ID+"/feedback", `{"message":"a","position":1}`, 200, nil)
	}
	// These modes show every answer at once, so a hidden score is not even possible.
	_, err := a.db.Exec(t.Context(), `update public.exams set show_score = 'after_close', closes_at = now() + interval '1 day' where code = $1`, arenaCode)
	if err == nil {
		t.Error("an arena can hide its scores")
	}
}
