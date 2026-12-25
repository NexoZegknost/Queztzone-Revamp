package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	sampleCode = "EX-MAUTHU234567"
	paperCode  = "EX-MAUGAY234567"
	client1    = "00000000-0000-4000-8000-0000000000c1"
	client2    = "00000000-0000-4000-8000-0000000000c2"
	device1    = "00000000-0000-4000-8000-0000000000d1"
	device2    = "00000000-0000-4000-8000-0000000000d2"
)

type app struct {
	*testing.T
	db     *pgxpool.Pool
	url    string
	outbox *outbox
}

// newApp runs the server on a new database with the sample data.
func newApp(t *testing.T) app { return newAppWithGoogle(t, nil) }

func newAppWithGoogle(t *testing.T, google *googleAuth) app {
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		t.Skip("DATABASE_URL is not set")
	}
	ctx := context.Background()
	admin, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(admin.Close)
	name := "test_" + strings.ToLower(newCode())
	if _, err := admin.Exec(ctx, "create database "+name); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { admin.Exec(ctx, "drop database "+name+" with (force)") })

	config := admin.Config()
	config.ConnConfig.Database = name
	db, err := pgxpool.NewWithConfig(ctx, config)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(db.Close)
	for range 2 { // both commands can run again
		if err := migrate(ctx, db); err != nil {
			t.Fatal(err)
		}
		if err := seed(ctx, db); err != nil {
			t.Fatal(err)
		}
	}
	images := t.TempDir()
	if err := os.CopyFS(images, os.DirFS("images")); err != nil {
		t.Fatal(err)
	}
	sent := &outbox{}
	handler, err := routes(db, "http://localhost:3000", imageStore{dir: images}, google, nil, sent.send, "cron")
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(handler)
	t.Cleanup(srv.Close)
	return app{t, db, srv.URL, sent}
}

func (a app) exec(sql string, args ...any) {
	a.Helper()
	if _, err := a.db.Exec(context.Background(), sql, args...); err != nil {
		a.Fatal(err)
	}
}

type browser struct {
	app
	http *http.Client
}

func (a app) browser() browser {
	jar, _ := cookiejar.New(nil)
	return browser{a, &http.Client{Jar: jar}}
}

// call checks the status and returns the raw body, decoded into out if it is not nil.
func (b browser) call(method, path, body string, status int, out any) string {
	b.Helper()
	req, _ := http.NewRequest(method, b.url+path, strings.NewReader(body))
	res, err := b.http.Do(req)
	if err != nil {
		b.Fatal(err)
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(res.Body)
	if res.StatusCode != status {
		b.Fatalf("%s %s: got %d %s, want %d", method, path, res.StatusCode, raw, status)
	}
	if out != nil {
		if err := json.Unmarshal(raw, out); err != nil {
			b.Fatalf("%s: %v", raw, err)
		}
	}
	return string(raw)
}

func (b browser) fail(method, path, body string, want *apiError) {
	b.Helper()
	var got apiError
	b.call(method, path, body, want.status, &got)
	if got.Code != want.Code {
		b.Fatalf("%s %s: got error %q, want %q", method, path, got.Code, want.Code)
	}
}

func (b browser) start(code, body string) (resumeCode string) {
	b.Helper()
	var started struct{ ResumeCode string }
	b.call("POST", "/api/exams/"+code+"/attempts", body, 201, &started)
	return started.ResumeCode
}

type opened struct {
	Status  string
	Attempt *openedAttempt
}

func (b browser) open(code, client, device string) (o opened) {
	b.Helper()
	b.call("POST", "/api/exams/"+code+"/attempt/open",
		fmt.Sprintf(`{"clientId":%q,"deviceId":%q}`, client, device), 200, &o)
	return o
}

func saveBody(client string, revision int, changes ...change) string {
	body, _ := json.Marshal(map[string]any{"clientId": client, "revision": revision, "changes": changes})
	return string(body)
}

// answers returns the right answer of every question, or a wrong one for the given positions.
func (a app) answers(questions []question, wrong ...int) (changes []change) {
	a.Helper()
	rows, err := a.db.Query(context.Background(), `select q.prompt, k.answer from public.questions q
		join public.question_keys k on k.question_id = q.id`)
	if err != nil {
		a.Fatal(err)
	}
	keys := map[string][]string{}
	var prompt string
	var key answerKey
	if _, err := pgx.ForEachRow(rows, []any{&prompt, &key}, func() error {
		keys[prompt] = slices.Clone(key.Correct)
		return nil
	}); err != nil {
		a.Fatal(err)
	}
	for _, q := range questions {
		selected := keys[q.Prompt]
		if slices.Contains(wrong, q.Position) {
			for _, o := range q.Content.Options {
				if !slices.Contains(selected, o.ID) {
					selected = []string{o.ID}
					break
				}
			}
		}
		changes = append(changes, change{q.Position, &answer{Selected: selected}, false})
	}
	return changes
}

func TestTakeExam(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	const path = "/api/exams/" + sampleCode

	var list struct{ Exams []examSummary }
	b.call("GET", "/api/exams?q=KIỂM", "", 200, &list)
	if len(list.Exams) != 1 || list.Exams[0].Code != sampleCode || list.Exams[0].QuestionCount != 11 {
		t.Fatalf("public list: %+v", list)
	}
	var info struct {
		State              string
		HasMultipleAnswers bool
		Attempt            *attemptSummary
	}
	if raw := b.call("GET", "/api/exams/ex%20mauthu-234567", "", 200, &info); info.State != "open" ||
		!info.HasMultipleAnswers || info.Attempt != nil || strings.Contains(raw, "safekey\":") {
		t.Fatalf("exam: %s", raw)
	}
	b.fail("POST", path+"/attempt/open", `{"clientId":"`+client1+`","deviceId":"`+device1+`"}`, errNoAttempt)
	b.fail("POST", path+"/attempts", `{"name":"  "}`, errInvalidName)

	resumeCode := b.start(sampleCode, `{"name":" Nguyễn An "}`)
	b.fail("PUT", path+"/attempt", saveBody(client1, 1), errOtherDevice) // not opened yet
	paper := b.open(sampleCode, client1, device1)
	if paper.Status != "opened" || len(paper.Attempt.Questions) != 11 || len(paper.Attempt.Groups) != 1 ||
		paper.Attempt.LearnerName != "Nguyễn An" || *paper.Attempt.SecondsLeft < 2690 {
		t.Fatalf("opened: %+v", paper)
	}
	var grouped []int
	for _, q := range paper.Attempt.Questions {
		if q.GroupID != nil {
			grouped = append(grouped, q.Position)
		}
	}
	if len(grouped) != 3 || grouped[2]-grouped[0] != 2 {
		t.Fatalf("group is split: %v", grouped)
	}

	// Nothing about the answers may reach the browser before the test is submitted.
	raw := b.call("POST", path+"/attempt/open", `{"clientId":"`+client1+`","deviceId":"`+device1+`"}`, 200, nil)
	for _, secret := range []string{"correct", "explanation", "fixedOrder", `"key"`, `"score"`, `"number"`} {
		if strings.Contains(raw, secret) {
			t.Errorf("open leaks %s", secret)
		}
	}
	b.fail("GET", path+"/attempt/result", "", errNotSubmitted)

	changes := a.answers(paper.Attempt.Questions, 2)
	changes[0].Marked = true
	b.call("PUT", path+"/attempt", `{"clientId":"`+client1+`","revision":1,"highlights":[{"from":1}]}`, 200, nil)
	b.call("PUT", path+"/attempt", saveBody(client1, 3, changes[:5]...), 200, nil)
	var saved saveResponse
	b.call("PUT", path+"/attempt", saveBody(client1, 2, change{1, nil, false}), 200, &saved) // late and out of date
	if saved.Revision != 3 {
		t.Errorf("late save: %+v", saved)
	}
	b.fail("PUT", path+"/attempt", saveBody(client2, 4), errOtherDevice)
	b.fail("PUT", path+"/attempt", `{"clientId":"`+client1+`","revision":4,"highlights":{}}`, errInvalidRequest)

	// Another browser continues with the resume code.
	other := a.browser()
	var entered map[string]string
	other.call("POST", "/api/codes", `{"code":"`+strings.ToLower(resumeCode[:4]+"-"+resumeCode[4:])+`"}`, 200, &entered)
	if entered["kind"] != "resume" || entered["examCode"] != sampleCode {
		t.Fatalf("resume: %v", entered)
	}
	again := b.open(sampleCode, client1, device1)
	first := again.Attempt.Questions[0]
	if first.Answer == nil || !first.Marked || again.Attempt.Revision != 3 ||
		*again.Attempt.PreviousClientID != client1 || !bytes.Contains(again.Attempt.Highlights, []byte("from")) {
		t.Fatalf("reopened: %+v", again.Attempt)
	}
	for i, q := range again.Attempt.Questions {
		if !slices.Equal(q.Content.Options, paper.Attempt.Questions[i].Content.Options) {
			t.Fatal("order changed after reopening")
		}
	}

	// Leave question 11 blank.
	var submitted struct{ ChangesSaved bool }
	for range 2 {
		b.call("POST", path+"/attempt/submit", saveBody(client1, 4, changes[5:10]...), 200, &submitted)
		if !submitted.ChangesSaved {
			t.Error("last changes were not saved")
		}
	}
	b.fail("PUT", path+"/attempt", saveBody(client1, 5), errSubmitted)
	other.fail("POST", "/api/codes", `{"code":"`+resumeCode+`"}`, errNotFound)

	var res result
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.Score != 8.18 || res.MaxScore != 10 || res.Unanswered != 1 || res.SubmittedBecause != nil { // 9 of 11
		t.Errorf("result: %+v", res)
	}
	if len(res.Questions) != 11 || *res.Questions[0].Score != 1 || *res.Questions[1].Score != 0 ||
		len(res.Questions[0].Key.Correct) == 0 || res.Questions[0].Number == 0 {
		t.Errorf("review: %+v", res.Questions)
	}
}

func TestResultRelease(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	const path = "/api/exams/" + paperCode
	b.fail("POST", path+"/attempts", `{"name":"An","safekey":"0000"}`, errWrongSafekey)
	b.start(paperCode, `{"name":"An","safekey":"1234"}`)
	paper := b.open(paperCode, client1, device1)
	b.call("POST", path+"/attempt/submit", saveBody(client1, 1, a.answers(paper.Attempt.Questions, 1)...), 200, nil)

	var penalty float64
	for _, q := range paper.Attempt.Questions[:1] {
		penalty = q.Penalty
	}
	var res result
	raw := b.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.Score != totalScore(10-penalty, 11, 10) || penalty == 0 {
		t.Errorf("score %v with penalty %v", *res.Score, penalty)
	}
	if res.Questions != nil || strings.Contains(raw, "correct") {
		t.Errorf("answers are shown: %s", raw)
	}

	// Until the last learner is done, after_close shows neither the score nor the answers.
	a.exec(`update public.exams set show_score = 'after_close', show_answers = 'after_close',
		closes_at = now() + interval '1 hour' where code = $1`, paperCode)
	res = result{}
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if res.Score != nil || res.Questions != nil {
		t.Errorf("released too early: %+v", res)
	}
	a.exec(`update public.exams set closes_at = now() - interval '1 minute' where code = $1`, paperCode)
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if res.Score == nil || len(res.Questions) != 11 {
		t.Errorf("not released after closing: %+v", res)
	}
}

func TestTimeLimit(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	const path = "/api/exams/" + sampleCode
	resumeCode := b.start(sampleCode, `{"name":"An"}`)
	paper := b.open(sampleCode, client1, device1)
	changes := a.answers(paper.Attempt.Questions)
	b.call("PUT", path+"/attempt", saveBody(client1, 1, changes[0]), 200, nil)

	// 5 seconds late is accepted, and extra time counts.
	a.exec(`update public.attempts set started_at = now() - interval '45 minutes 5 seconds'`)
	var saved saveResponse
	b.call("PUT", path+"/attempt", saveBody(client1, 2, changes[1]), 200, &saved)
	if saved.SecondsLeft == nil || *saved.SecondsLeft != 0 {
		t.Errorf("seconds left: %+v", saved)
	}
	a.exec(`update public.attempts set started_at = now() - interval '46 minutes', extra_minutes = 5`)
	b.call("PUT", path+"/attempt", saveBody(client1, 3, changes[2]), 200, nil)

	a.exec(`update public.attempts set extra_minutes = 0`)
	a.browser().fail("POST", "/api/codes", `{"code":"`+resumeCode+`"}`, errNotFound) // it must not open the result
	b.fail("PUT", path+"/attempt", saveBody(client1, 4, changes[3]), errSubmitted)
	var submitted struct{ ChangesSaved bool }
	b.call("POST", path+"/attempt/submit", saveBody(client1, 4, changes[3]), 200, &submitted)
	var res result
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if submitted.ChangesSaved || res.Unanswered != 8 || res.DurationSeconds != 45*60 ||
		res.SubmittedBecause == nil || *res.SubmittedBecause != "time" {
		t.Errorf("late submit: %+v, result %+v", submitted, res)
	}
}

func TestTwoDevices(t *testing.T) {
	a := newApp(t)
	b := a.browser() // both devices share the cookie here, the server tells them apart by deviceId
	const path = "/api/exams/" + sampleCode
	b.start(sampleCode, `{"name":"An"}`)
	paper := b.open(sampleCode, client1, device1)
	b.call("PUT", path+"/attempt", saveBody(client1, 1, a.answers(paper.Attempt.Questions)[0]), 200, nil)

	var info struct{ Attempt attemptSummary }
	b.call("GET", path+"?deviceId="+device2, "", 200, &info)
	if !info.Attempt.InUseElsewhere || info.Attempt.Answered != 1 {
		t.Errorf("summary: %+v", info.Attempt)
	}
	// A closed page is not a conflict.
	b.call("PUT", path+"/attempt", `{"clientId":"`+client1+`","revision":2,"closing":true}`, 200, nil)
	if o := b.open(sampleCode, client2, device2); o.Status != "opened" {
		t.Fatalf("after closing: %s", o.Status)
	}
	if o := b.open(sampleCode, client1, device1); o.Status != "warned" || o.Attempt == nil {
		t.Fatalf("first conflict: %+v", o)
	}
	b.fail("PUT", path+"/attempt", saveBody(client2, 3), errOtherDevice)
	b.fail("POST", path+"/attempt/submit", saveBody(client2, 3), errOtherDevice)
	if o := b.open(sampleCode, client2, device2); o.Status != "submitted" || o.Attempt != nil {
		t.Fatalf("second conflict: %+v", o)
	}
	b.fail("PUT", path+"/attempt", saveBody(client1, 3), errSubmitted)
	var res result
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.SubmittedBecause != "devices" || *res.Score != 0.91 {
		t.Errorf("result: %+v", res)
	}
}

func TestEntry(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	const path = "/api/exams/" + sampleCode
	set := func(assignments string) {
		t.Helper()
		a.exec(`update public.exams set `+assignments+` where code = $1`, sampleCode)
	}

	set(`access = 'private'`)
	b.fail("GET", path, "", errNotFound)
	b.fail("GET", "/api/exams/EX-AAAAAAAAAAAA", "", errNotFound)
	b.fail("GET", "/api/exams/nonsense", "", errNotFound)
	b.fail("POST", "/api/codes", `{"code":"`+sampleCode+`"}`, errNotFound)
	b.fail("POST", path+"/attempts", `{"name":""}`, errNotFound) // before asking for a name
	set(`access = 'restricted'`)
	var list struct{ Exams []examSummary }
	if b.call("GET", "/api/exams?q=kiểm", "", 200, &list); len(list.Exams) != 0 {
		t.Errorf("restricted test is listed: %+v", list)
	}
	set(`opens_at = now() + interval '1 hour'`)
	b.fail("POST", path+"/attempts", `{"name":"An"}`, errNotOpen)
	set(`opens_at = null, closes_at = now()`)
	b.fail("POST", path+"/attempts", `{"name":"An"}`, errClosed)
	set(`closes_at = null, allow_guests = false`)
	b.fail("POST", path+"/attempts", `{"name":"An"}`, errSignIn)
	set(`allow_guests = true, require_joinkey = true`)

	a.exec(`insert into public.joinkeys (code, exam_id) select 'ABCD2345', id from public.exams where code = $1`, sampleCode)
	var entered map[string]string
	b.call("POST", "/api/codes", `{"code":"abcd 2345"}`, 200, &entered)
	if entered["kind"] != "joinkey" {
		t.Errorf("joinkey: %v", entered)
	}
	b.fail("POST", path+"/attempts", `{"name":"An","joinkey":"WRNG2345"}`, errWrongJoinkey)

	// A start that fails later gives the joinkey back.
	a.exec(`update public.package_parts set draw_count = 100 where position = 1`)
	b.fail("POST", path+"/attempts", `{"name":"An","joinkey":"ABCD2345"}`, errNotReady)
	a.exec(`update public.package_parts set draw_count = 8 where position = 1`)

	var wg sync.WaitGroup
	statuses := make([]int, 10)
	for i := range statuses {
		wg.Go(func() {
			res, err := http.Post(a.url+path+"/attempts", "application/json",
				strings.NewReader(`{"name":"An","joinkey":"abcd-2345"}`))
			if err == nil {
				res.Body.Close()
				statuses[i] = res.StatusCode
			}
		})
	}
	wg.Wait()
	slices.Sort(statuses)
	if statuses[0] != 201 || statuses[1] != 409 || statuses[9] != 409 {
		t.Errorf("one joinkey, ten learners: %v", statuses)
	}
	b.fail("POST", path+"/attempts", `{"name":"An","joinkey":"ABCD2345"}`, errJoinkeyUsed)

	a.exec(`insert into public.failed_codes (ip) select '127.0.0.1' from generate_series(1, 60)`)
	b.fail("POST", "/api/codes", `{"code":"ABCD2345"}`, errTooManyTries)
	b.fail("POST", path+"/attempts", `{"name":"An","joinkey":"ABCD2345"}`, errTooManyTries)
}

func TestStartLimit(t *testing.T) {
	a := newApp(t)
	a.exec(`insert into public.attempt_starts (ip) select '127.0.0.1' from generate_series(1, $1::int)`, maxStartsPerDay-1)
	a.browser().start(sampleCode, `{"name":"An"}`)
	path, last := "/api/exams/"+sampleCode+"/attempts", a.browser()
	last.fail("POST", path, `{"name":"Bình"}`, errTooManyStarts)
	a.exec(`update public.attempt_starts set started_at = now() - interval '25 hours'`)
	last.start(sampleCode, `{"name":"Bình"}`)
}

func TestClientIP(t *testing.T) {
	for header, want := range map[string]string{
		"":                              "192.0.2.1",
		"not an address":                "192.0.2.1",
		"203.0.113.9, 198.51.100.7":     "198.51.100.7",
		"::ffff:198.51.100.7":           "198.51.100.7",
		"2001:db8:1:2:aaaa:bbbb:c:d":    "2001:db8:1:2::",
		"9.9.9.9, 2001:db8:1:2:3:4:5:6": "2001:db8:1:2::",
	} {
		r := httptest.NewRequest("GET", "/", nil) // from 192.0.2.1
		r.Header.Set("X-Forwarded-For", header)
		if got := clientIP(r); got != want {
			t.Errorf("%q: got %q, want %q", header, got, want)
		}
	}
}

func TestPoints(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	a.exec(`update public.package_parts set draw = 'all', draw_count = null, group_size = null where position = 1`)
	a.exec(`delete from public.package_parts where position = 2`)
	a.exec(`update public.exams set scoring = 'free', total_points = null, shuffle_questions = false,
		shuffle_options = false where code = $1`, sampleCode)
	a.exec(`insert into public.exam_points select e.id, q.number, 5 from public.exams e, public.questions q
		where e.code = $1 and q.prompt like '%2x - 6%'`, sampleCode)

	var info examSummary
	if b.call("GET", "/api/exams/"+sampleCode, "", 200, &info); info.QuestionCount != 12 {
		t.Errorf("question count: %d", info.QuestionCount)
	}
	b.start(sampleCode, `{"name":"An"}`)
	paper := b.open(sampleCode, client1, device1)
	b.call("POST", "/api/exams/"+sampleCode+"/attempt/submit",
		saveBody(client1, 1, a.answers(paper.Attempt.Questions, 1)...), 200, nil)
	var res result
	b.call("GET", "/api/exams/"+sampleCode+"/attempt/result", "", 200, &res)
	if *res.Score != 15 || res.MaxScore != 16 {
		t.Errorf("free points: %v of %v", *res.Score, res.MaxScore)
	}
	for i := 1; i < len(res.Questions); i++ {
		if res.Questions[i].Number < res.Questions[i-1].Number {
			t.Error("questions are shuffled although the option is off")
		}
	}
}

func TestRequests(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.call("GET", "/images/7d1f0a52-3c64-4b8e-9a17-2e5b8c90d341", "", 200, nil)
	b.call("GET", "/images/..%2fgo", "", 404, nil)
	b.fail("GET", "/api/exams?q=%00", "", errInvalidRequest)

	// A question without a key must not vanish from the score.
	b.start(sampleCode, `{"name":"An"}`)
	b.open(sampleCode, client1, device1)
	a.exec(`delete from public.question_keys`)
	b.fail("POST", "/api/exams/"+sampleCode+"/attempt/submit", saveBody(client1, 1), errInternal)

	req, _ := http.NewRequest("POST", a.url+"/api/exams/"+sampleCode+"/attempts", strings.NewReader(`{"name":"An"}`))
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	req.Header.Set("Origin", "https://evil.example")
	res, err := http.DefaultClient.Do(req)
	if err != nil || res.StatusCode != 403 {
		t.Errorf("cross-site request: %v, %v", res, err)
	}
}
