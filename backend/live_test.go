package main

import (
	"context"
	"fmt"
	"strings"
	"testing"
)

type seenRoom struct {
	Title, Code string
	Room        *hostState
}

// newLive makes the sample arena live, with its owner signed in as host.
func newLive(t *testing.T) (a app, host browser, manage string) {
	a = newApp(t)
	host = a.browser()
	id := host.signIn("lecturer")
	a.exec(`update public.package_parts set type = 'multiple_choice', draw = 'random', draw_count = 2, points = 1
		where package_id = '5a3b1c00-0000-4000-8000-000000000007' and position = 1`)
	a.exec(`delete from public.package_parts where package_id = '5a3b1c00-0000-4000-8000-000000000007' and position > 1`)
	a.exec(`update public.exams set live = true, owner_id = $2::uuid where code = $1`, arenaCode, id)
	return a, host, "/api/manage/exams/5a3b1c00-0000-4000-8000-00000000000a/live"
}

// skip lets time pass in every room.
func (a app) skip(seconds int) {
	a.Helper()
	a.exec(`update public.live_rooms set opens_at = opens_at - make_interval(secs => $1::int),
		closes_at = closes_at - make_interval(secs => $1::int)`, seconds)
	a.exec(`update public.attempt_questions set opened_at = opened_at - make_interval(secs => $1::int),
		locked_at = locked_at - make_interval(secs => $1::int)`, seconds)
}

func (b browser) room(manage string) *hostState {
	b.Helper()
	var got seenRoom
	b.call("GET", manage, "", 200, &got)
	return got.Room
}

func TestLiveArena(t *testing.T) {
	a, host, manage := newLive(t)
	const path = "/api/exams/" + arenaCode
	an, binh, chi := a.browser(), a.browser(), a.browser()
	an.signIn("learner")
	binh.signIn("learner")
	chi.signIn("learner")
	an.fail("POST", path+"/attempts", `{}`, errNoRoom)
	an.fail("POST", manage, "", errLecturerOnly)
	stranger := a.browser()
	stranger.signIn("lecturer")
	stranger.fail("POST", manage, "", errExamNotFound)
	stranger.fail("GET", manage, "", errExamNotFound)

	host.call("POST", manage, "", 200, nil)
	host.call("POST", manage, "", 200, nil) // the same room
	host.fail("POST", manage+"/next", `{"position":0}`, errNoPlayers)
	an.start(arenaCode, `{}`)
	binh.start(arenaCode, `{}`)
	if room := host.room(manage); room.Phase != "lobby" || len(room.Names) != 2 || room.Total != 2 {
		t.Fatalf("lobby: %+v", room)
	}

	// The handlers of a solo arena must not open, answer or submit a live attempt.
	client := `{"clientId":"` + client1 + `","deviceId":"` + device1 + `","position":1,"revision":1}`
	an.fail("POST", path+"/attempt/open", client, errLive)
	for _, name := range []string{"next", "lock", "submit"} {
		an.fail("POST", path+"/attempt/"+name, client, errOtherDevice)
	}
	an.fail("PUT", path+"/attempt", client, errOtherDevice)

	play := func(b browser, seen string) (got playerState) {
		t.Helper()
		raw := b.call("GET", path+"/live?seen="+seen, "", 200, &got)
		if got.Phase != "answer" && got.Phase != "ended" {
			for _, secret := range []string{`"key"`, "explanation", `"score"`, `"outcome"`, "ranking"} {
				if strings.Contains(raw, secret) {
					t.Fatalf("%s leaks %s: %s", got.Phase, secret, raw)
				}
			}
		}
		return got
	}
	answer := func(b browser, position int, answer *answer) bool {
		t.Helper()
		var got struct{ Saved bool }
		b.call("POST", path+"/live/answer", fmt.Sprintf(`{"position":%d,"answer":%s}`, position, toJSON(answer)), 200, &got)
		return got.Saved
	}

	host.call("POST", manage+"/next", `{"position":0}`, 200, nil)
	host.call("POST", manage+"/next", `{"position":0}`, 200, nil) // a second click
	early := play(an, "lobby0")
	if early.Phase != "ready" || early.Position != 1 || early.Question != nil || *early.Seconds < 3 || *early.Seconds > 4 {
		t.Fatalf("before the question opens: %+v", early)
	}
	if room := host.room(manage); room.Question != nil {
		t.Error("the host sees the question early")
	}
	if answer(an, 1, &answerX) {
		t.Error("answered before the question opened")
	}
	chi.start(arenaCode, `{}`) // late, but still gets this question

	a.skip(4 + 30)
	q := play(an, early.Version)
	if q.Phase != "question" || q.Question == nil || *q.Seconds < 28 || *q.Seconds > 30 {
		t.Fatalf("open question: %+v", q)
	}
	for _, b := range []browser{binh, chi} {
		if got := play(b, ""); got.Question == nil || toJSON(got.Question) != toJSON(q.Question) {
			t.Fatalf("another question: %+v", got)
		}
	}
	if again := play(an, q.Version); again.Question != nil || again.Seconds == nil {
		t.Errorf("sent again: %+v", again)
	}
	right := a.answers([]question{*q.Question})[0].Answer
	wrong := a.answers([]question{*q.Question}, 1)[0].Answer
	if !answer(an, 1, right) || !answer(an, 1, wrong) { // the second one does not count
		t.Error("answer refused")
	}
	if got := play(an, q.Version); !got.Locked || got.Phase != "question" {
		t.Errorf("answered: %+v", got)
	}
	if answer(an, 2, right) {
		t.Error("answered a question that is not open")
	}
	an.fail("GET", path+"/attempt/result", "", errNotSubmitted)
	room := host.room(manage)
	if room.Answered != 1 || room.Players != 3 || room.Question.QuestionResult != nil || room.Question.Answer != nil || room.Scored != 0 {
		t.Errorf("host during the question: %+v", room)
	}
	host.fail("POST", manage+"/next", `{"position":1}`, errInvalidRequest)

	// Closing early leaves some seconds, and closes at once when everybody has answered.
	host.call("POST", manage+"/close", `{"position":1}`, 200, nil)
	if got := play(binh, q.Version); got.Phase != "question" || *got.Seconds > 3 {
		t.Errorf("closing: %+v", got)
	}
	a.skip(4) // past the end, within the 2 seconds for the network
	if !answer(binh, 1, wrong) {
		t.Error("an answer on its way got lost")
	}
	if got := play(binh, ""); got.Phase != "question" {
		t.Errorf("the key is out while answers still count: %+v", got)
	}
	a.skip(2)
	if answer(chi, 1, right) {
		t.Error("answered after the key was shown")
	}
	got := play(an, q.Version)
	if got.Phase != "answer" || got.Question.Outcome != "right" || *got.Question.Score < 370 || *got.Question.Score > 376 ||
		len(got.Ranking) != 3 || !got.Ranking[0].Mine || got.Ranking[0].Score != *got.Question.Score || got.Ranking[1].Mine {
		t.Fatalf("closed question: %+v %+v", got.Question.QuestionResult, got.Ranking)
	}
	if got := play(chi, ""); got.Question.Outcome != "blank" || got.Ranking[2].Place != 3 || !got.Ranking[2].Mine { // slower than Bình
		t.Errorf("no answer: %+v %+v", got.Question.QuestionResult, got.Ranking)
	}
	room = host.room(manage)
	if room.Phase != "answer" || room.Scored != 1 || len(room.Question.Key.Correct) == 0 || room.Question.Answer != nil ||
		room.Question.Outcome != "blank" || len(room.Ranking) != 3 {
		t.Errorf("host after the question: %+v", room)
	}

	host.call("POST", manage+"/next", `{"position":1}`, 200, nil)
	a.skip(4)
	q = play(an, "")
	for _, b := range []browser{an, binh, chi} {
		if !answer(b, 2, a.answers([]question{*q.Question})[0].Answer) {
			t.Error("answer refused")
		}
	}
	host.call("POST", manage+"/close", `{"position":2}`, 200, nil)
	if got := play(chi, ""); got.Phase != "answer" || got.Question.Outcome != "right" {
		t.Errorf("everybody answered: %+v", got)
	}
	host.fail("POST", manage+"/next", `{"position":2}`, errInvalidRequest) // it was the last one
	host.call("POST", manage+"/end", "", 200, nil)
	host.fail("POST", manage+"/end", "", errNoRoom)
	final := play(an, "")
	var res result
	an.call("GET", path+"/attempt/result", "", 200, &res)
	if final.Phase != "ended" || final.Ranking[0].Score != *res.Score || *res.Score < 860 || len(res.Questions) != 2 {
		t.Errorf("ended: %+v, result %v", final.Ranking, *res.Score)
	}
	var board struct{ Attempts []rankedAttempt }
	an.call("GET", path+"/leaderboard", "", 200, &board)
	if len(board.Attempts) != 3 || !board.Attempts[0].Mine || board.Attempts[2].LearnerName == "" {
		t.Errorf("leaderboard: %+v", board)
	}
	if room := host.room(manage); room.Phase != "ended" || len(room.Ranking) != 3 {
		t.Errorf("host at the end: %+v", room)
	}

	// The next room is for other people, everybody plays an arena once.
	host.call("POST", manage, "", 200, nil)
	an.fail("POST", path+"/attempts", `{}`, errAttemptsUsed)
}

var answerX = answer{Selected: []string{"x"}}

func TestLiveRoomCancelled(t *testing.T) {
	a, host, manage := newLive(t)
	const path = "/api/exams/" + arenaCode
	a.exec(`update public.exams set require_joinkey = true, allow_guests = true where code = $1`, arenaCode)
	a.exec(`insert into public.joinkeys (code, exam_id) select 'ABCD2345', id from public.exams where code = $1`, arenaCode)
	host.call("POST", manage, "", 200, nil)
	guest := a.browser()
	guest.start(arenaCode, `{"name":"An","joinkey":"ABCD2345"}`)
	host.call("POST", manage+"/end", "", 200, nil)
	guest.fail("GET", path+"/live", "", errNoAttempt)
	if room := host.room(manage); room != nil {
		t.Errorf("room: %+v", room)
	}
	host.call("POST", manage, "", 200, nil)
	guest.start(arenaCode, `{"name":"An","joinkey":"ABCD2345"}`) // the joinkey was not used up

	// Ending while the first question is about to open must not count negative time.
	host.call("POST", manage+"/next", `{"position":0}`, 200, nil)
	host.call("POST", manage+"/end", "", 200, nil)
	var res result
	guest.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.Score != 0 || res.DurationSeconds != 0 {
		t.Errorf("result: %+v", res)
	}
}

func TestLiveRoomLimits(t *testing.T) {
	a, host, manage := newLive(t)
	const path = "/api/exams/" + arenaCode
	set := func(sql string) { a.exec(`update public.exams set `+sql+` where code = $1`, arenaCode) }
	// An essay that came into the package after the test was saved.
	swap := func(from, to string) {
		a.exec(`update public.package_parts set type = $2 where type = $1`, from, to)
		a.exec(`update public.questions set type = $2 where type = $1`, from, to)
	}
	swap("multiple_choice", "essay")
	host.fail("POST", manage, "", errEssayInArena)
	swap("essay", "multiple_choice")

	set(`access = 'private'`)
	host.fail("POST", manage, "", errPrivateExam)
	set(`access = 'public', closes_at = now()`)
	host.fail("POST", manage, "", errClosed)
	set(`closes_at = null`)
	host.call("POST", manage, "", 200, nil)
	b := a.browser()
	b.signIn("learner")
	b.start(arenaCode, `{}`)
	host.call("POST", manage+"/next", `{"position":0}`, 200, nil)
	a.skip(4)

	// The test closes in the middle of a question: the room finishes that question, and no other one opens.
	set(`closes_at = now() - interval '1 minute'`)
	if (&server{db: a.db}).submitExpired(context.Background(), "true") != nil {
		t.Error("submitExpired failed")
	}
	var saved struct{ Saved bool }
	b.call("POST", path+"/live/answer", `{"position":1,"answer":{"selected":["x"]}}`, 200, &saved)
	var state playerState
	b.call("GET", path+"/live", "", 200, &state)
	if !saved.Saved || state.Phase != "question" || a.text(`select count(submitted_at)::text from public.attempts`) != "0" {
		t.Errorf("closed test: saved %v, %+v", saved, state.liveState)
	}
	a.skip(62)
	host.fail("POST", manage+"/next", `{"position":1}`, errClosed)

	// The email job ends a room that was left open.
	set(`closes_at = null`)
	a.skip(7 * 3600)
	a.exec(`update public.live_rooms set created_at = created_at - interval '7 hours'`)
	if err := (&server{db: a.db}).endStaleRooms(context.Background()); err != nil {
		t.Fatal(err)
	}
	if room := host.room(manage); room.Phase != "ended" {
		t.Errorf("stale room: %+v", room)
	}
	set(`live = false`)
	host.fail("POST", manage, "", errInvalidRequest)
}

func TestLiveSetting(t *testing.T) {
	_, host, manage := newLive(t)
	path := strings.TrimSuffix(manage, "/live")
	var saved map[string]any
	save := func(live bool, want int) {
		t.Helper()
		saved["live"] = live
		host.call("PUT", path, toJSON(saved), want, nil)
		if want == 200 {
			host.call("GET", path, "", 200, &saved)
		}
	}
	host.call("GET", path, "", 200, &saved)
	host.exec(`update public.banks set owner_id = (select owner_id from public.exams where code = $1)`, arenaCode)
	save(false, 200)
	save(true, 200)
	if saved["live"] != true {
		t.Errorf("saved: %v", saved["live"])
	}
	host.call("POST", manage, "", 200, nil)
	save(false, 409) // people are coming into the room
	saved["mode"], saved["questionSeconds"] = "practice", nil
	host.call("POST", manage+"/end", "", 200, nil)
	save(true, 400) // only an arena
}
