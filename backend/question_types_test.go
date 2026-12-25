package main

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

const mixedCode = "EX-MAUBAD234567"

func TestTrueFalseAndNumeric(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	const path = "/api/exams/" + mixedCode
	a.exec(`update public.exams set penalize_wrong = true, total_points = null where code = $1`, mixedCode)

	var info examInfo
	b.call("GET", path, "", 200, &info)
	if !slices.Equal(info.QuestionTypes, []string{"multiple_choice", "numeric", "true_false"}) ||
		info.TrueFalseScale != "thpt_2025" || info.QuestionCount != 10 {
		t.Fatalf("exam: %+v", info)
	}

	b.start(mixedCode, `{"name":"An"}`)
	raw := b.call("POST", path+"/attempt/open", `{"clientId":"`+client1+`","deviceId":"`+device1+`"}`, 200, nil)
	for _, secret := range []string{"correct", "fixedOrder", "explanation", `"key"`, `"value"`, "1.4142", `"statements":{`, "thpt"} {
		if strings.Contains(raw, secret) {
			t.Errorf("open leaks %s: %s", secret, raw)
		}
	}
	questions := b.open(mixedCode, client1, device1).Attempt.Questions

	byPrompt := func(part string) question {
		i := slices.IndexFunc(questions, func(q question) bool { return strings.Contains(q.Prompt, part) })
		return questions[i]
	}
	cubic, dice := byPrompt("x^3"), byPrompt("xúc xắc")
	if len(cubic.Content.Statements) != 4 || cubic.Penalty != 0 || byPrompt("log_2").Penalty != 0 {
		t.Fatalf("true/false: %+v", cubic)
	}
	statement := func(q question, part string) string {
		i := slices.IndexFunc(q.Content.Statements, func(o option) bool { return strings.Contains(o.Text, part) })
		return q.Content.Statements[i].ID
	}
	three := map[string]bool{ // the last one is blank
		statement(cubic, "Đạo hàm"): true, statement(cubic, "đồng biến"): false, statement(cubic, "cực đại"): true}
	one := map[string]bool{statement(dice, "mẫu"): true}
	b.call("PUT", path+"/attempt", saveBody(client1, 1,
		change{cubic.Position, &answer{Statements: three}, false},
		change{dice.Position, &answer{Statements: one}, false},
		change{byPrompt("log_2").Position, &answer{Text: "4,0"}, false},
		change{byPrompt("2x + 5").Position, &answer{Text: "hai"}, false}, // not a number: left blank
		change{byPrompt(`\sqrt{2}`).Position, &answer{Text: "1.41"}, false},
		change{byPrompt("chu vi").Position, &answer{Text: "1,592"}, false},
	), 200, nil)
	b.fail("PUT", path+"/attempt", saveBody(client1, 2, change{1, &answer{Text: strings.Repeat("1", 65)}, false}), errInvalidRequest)
	b.call("GET", path, "", 200, &info)
	if info.Attempt.Answered != 3 { // neither of the unfinished true/false questions counts
		t.Errorf("answered: %+v", info.Attempt)
	}

	// The scale is fixed when the attempt starts.
	a.exec(`update public.exams set true_false_scale = 'even' where code = $1`, mixedCode)
	b.call("POST", path+"/attempt/submit", saveBody(client1, 2), 200, nil)
	var res result
	b.call("GET", path+"/attempt/result", "", 200, &res)
	if *res.Score != 1.6 || res.MaxScore != 5 || res.Unanswered != 5 { // 0.5 + 0.1 + 0.5 + 0.5
		t.Errorf("result: %v of %v, %d blank", *res.Score, res.MaxScore, res.Unanswered)
	}
	root := res.Questions[byPrompt(`\sqrt{2}`).Position-1]
	if root.Key.Value != "1.414" || *root.Score != 0 || root.Answer.Text != "1.41" {
		t.Errorf("exact answer: %+v", root.QuestionResult)
	}
	if got := res.Questions[cubic.Position-1]; len(got.Key.Statements) != 4 || *got.Score != 0.5 {
		t.Errorf("review: %+v", got.QuestionResult)
	}

	// Changing an answer key scores the submitted attempt again, on the same scale.
	b.signIn("lecturer")
	a.exec(`update public.banks set owner_id = (select id from public.users where google_sub <> 'sample-lecturer')`)
	q := b.question(res.Questions[cubic.Position-1].Number)
	q.Answer = []byte(strings.Replace(string(q.Answer), `true`, `false`, 1)) // one of the three right ones or the blank one
	if saved := b.save(q); saved.NewVersion || saved.Regraded != 1 {
		t.Errorf("saved: %+v", saved)
	}
}

func TestEditTrueFalseAndNumeric(t *testing.T) {
	b := newApp(t).browser()
	b.signIn("lecturer")
	path := "/api/banks/" + b.newBank("Toán") + "/questions"
	body := func(kind, status, content, answer string) string {
		return fmt.Sprintf(`{"type":%q,"prompt":"?","status":%q,"content":%s,"answer":%s}`, kind, status, content, answer)
	}
	const statements = `{"statements":[{"id":"a","text":"1"},{"id":"b","text":"2"}]}`
	for _, tc := range []struct {
		kind, content, answer string
		draft, active         *apiError
	}{
		{"true_false", statements, `{"statements":{"a":true,"b":false}}`, nil, nil},
		{"true_false", statements, `{"statements":{"a":true}}`, nil, errIncomplete},
		{"true_false", statements, `{}`, nil, errIncomplete},
		{"true_false", `{"statements":[{"id":"a","text":" "}]}`, `{"statements":{"a":true}}`, nil, errIncomplete},
		{"true_false", statements, `{"statements":{"c":true}}`, errInvalidRequest, errInvalidRequest},
		{"true_false", `{"statements":[]}`, `{}`, errInvalidRequest, errInvalidRequest},
		{"numeric", `{"exact":false,"decimals":null}`, `{"value":"2,4565"}`, nil, nil},
		{"numeric", `{"exact":true,"decimals":0}`, `{"value":"-4"}`, nil, nil},
		{"numeric", `{"exact":false}`, `{"value":""}`, nil, errIncomplete},
		{"numeric", `{"exact":false}`, `{"value":"1/2"}`, errInvalidRequest, errInvalidRequest},
		{"numeric", `{"exact":true}`, `{"value":"4"}`, errInvalidRequest, errInvalidRequest},
		{"numeric", `{"exact":true,"decimals":7}`, `{"value":"4"}`, errInvalidRequest, errInvalidRequest},
	} {
		for status, want := range map[string]*apiError{"draft": tc.draft, "active": tc.active} {
			request := body(tc.kind, status, tc.content, tc.answer)
			if want != nil {
				b.fail("POST", path, request, want)
				continue
			}
			var saved savedQuestion
			b.call("POST", path, request, 200, &saved)
			if got := b.question(saved.Number); tc.answer == `{"value":"2,4565"}` && !strings.Contains(string(got.Answer), "2.4565") {
				t.Errorf("value: %s", got.Answer)
			}
		}
	}
}
