package main

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

const (
	blankContent  = `{"blanks":["9"],"caseSensitive":false}`
	blankAnswer   = `{"blanks":{"1":["Hà Nội"," "],"2":["1945"],"7":["bỏ"]}}`
	matchContent  = `{"left":[{"id":"l1","text":"một"},{"id":"l2","text":"hai"}],"right":[{"id":"r9","text":"1"},{"id":"r5","text":"2"},{"id":"r1","text":"3"}]}`
	matchAnswer   = `{"pairs":{"l1":"r9","l2":"r5"}}`
	orderContent  = `{"items":[{"id":"i7","text":"đầu"},{"id":"i3","text":"giữa"},{"id":"i5","text":"cuối"}]}`
	orderAnswer   = `{"order":["i7","i3","i5"]}`
	twoBlanks     = `Thủ đô là [[1]], năm [[2]], nhắc lại [[1]]`
	moreTypesPath = "/api/exams/" + mixedCode
)

func typedBody(kind, status, prompt, content, answer string) string {
	return fmt.Sprintf(`{"type":%q,"prompt":%q,"status":%q,"content":%s,"answer":%s}`, kind, prompt, status, content, answer)
}

// onlyQuestions makes the mixed sample test draw all questions of a new bank, which has the given ones.
func (a app) onlyQuestions(b browser, questions ...string) (bankID string) {
	a.Helper()
	bankID = b.newBank("Dạng mới")
	for _, q := range questions {
		b.call("POST", "/api/banks/"+bankID+"/questions", q, 200, nil)
	}
	var saved struct{ ID string }
	b.call("POST", "/api/banks/"+bankID+"/packages", `{"title":"Gói","parts":[{"draw":"all","points":1}]}`, 200, &saved)
	a.exec(`update public.exams set package_id = $2::uuid, shuffle_options = false, total_points = null,
		owner_id = (select owner_id from public.banks where id = $3::uuid) where code = $1`, mixedCode, saved.ID, bankID)
	return bankID
}

func TestFillMatchOrder(t *testing.T) {
	a := newApp(t)
	lecturer := a.browser()
	lecturer.signIn("lecturer")
	a.onlyQuestions(lecturer,
		typedBody("fill_blank", "active", twoBlanks, blankContent, blankAnswer),
		typedBody("matching", "active", "Nối", matchContent, matchAnswer),
		typedBody("ordering", "active", "Xếp", orderContent, orderAnswer))

	b := a.browser()
	var info examInfo
	b.call("GET", moreTypesPath, "", 200, &info)
	if !slices.Equal(info.QuestionTypes, []string{"fill_blank", "matching", "ordering"}) {
		t.Fatalf("types: %v", info.QuestionTypes)
	}
	b.start(mixedCode, `{"name":"An"}`)
	raw := b.call("POST", moreTypesPath+"/attempt/open", `{"clientId":"`+client1+`","deviceId":"`+device1+`"}`, 200, nil)
	for _, secret := range []string{"Hà Nội", "pairs", `"order"`, `"key"`} {
		if strings.Contains(raw, secret) {
			t.Errorf("open leaks %s: %s", secret, raw)
		}
	}
	questions := b.open(mixedCode, client1, device1).Attempt.Questions
	fill, match, order := questions[0], questions[1], questions[2]
	if !slices.Equal(fill.Content.Blanks, []string{"1", "2"}) || len(match.Content.Left) != 2 {
		t.Fatalf("content: %+v, %+v", fill.Content, match.Content)
	}
	// Even without shuffling, the stored order must not follow the answer key.
	if match.Content.Right[0].ID != "r1" || order.Content.Items[0].ID != "i3" {
		t.Errorf("the order gives the answer away: %+v, %+v", match.Content.Right, order.Content.Items)
	}

	save := func(revision int, f, m, o answer) {
		t.Helper()
		b.call("PUT", moreTypesPath+"/attempt", saveBody(client1, revision, change{1, &f, false}, change{2, &m, false}, change{3, &o, false}), 200, nil)
	}
	answered := func(want int) {
		t.Helper()
		b.call("GET", moreTypesPath, "", 200, &info)
		if info.Attempt.Answered != want {
			t.Errorf("answered: got %d, want %d", info.Attempt.Answered, want)
		}
	}
	save(1, answer{Blanks: map[string]string{"1": "hà nội", "2": " "}}, answer{Pairs: map[string]string{"l1": "r9"}}, answer{Order: []string{"i7"}})
	answered(0)
	save(2, answer{Blanks: map[string]string{"1": "hà nội", "2": "1954"}},
		answer{Pairs: map[string]string{"l1": "r9", "l2": "r5"}}, answer{Order: []string{"i7", "i5", "i3"}})
	answered(3)
	b.fail("PUT", moreTypesPath+"/attempt", saveBody(client1, 3, change{1, &answer{Blanks: map[string]string{"1": strings.Repeat("á", 101)}}, false}), errInvalidRequest)

	b.call("POST", moreTypesPath+"/attempt/submit", saveBody(client1, 4), 200, nil)
	var res result
	b.call("GET", moreTypesPath+"/attempt/result", "", 200, &res)
	if *res.Score != 1.83 || res.Questions[0].Outcome != "partial" || res.Questions[1].Outcome != "right" { // 1/2 + 1 + 1/3
		t.Errorf("result: %v, %+v", *res.Score, res.Questions)
	}
	if !slices.Equal(res.Questions[0].Key.Blanks["1"], []string{"Hà Nội"}) || res.Questions[2].Key.Order[0] != "i7" {
		t.Errorf("keys: %+v", res.Questions)
	}

	var stats examStatistics
	lecturer.call("GET", "/api/manage/exams/"+a.text(`select id::text from public.exams where code = $1`, mixedCode)+"/statistics", "", 200, &stats)
	if len(stats.Questions) != 3 || len(stats.Questions[0].Tally) != 0 {
		t.Errorf("statistics: %+v", stats.Questions)
	}

	// One more accepted text scores the submitted attempt again.
	q := lecturer.question(res.Questions[0].Number)
	q.Answer = []byte(`{"blanks":{"1":["Hà Nội"],"2":["1945","1954"]}}`)
	if saved := lecturer.save(q); saved.NewVersion || saved.Regraded != 1 {
		t.Errorf("saved: %+v", saved)
	}
	b.call("GET", moreTypesPath+"/attempt/result", "", 200, &res)
	if *res.Score != 2.33 {
		t.Errorf("regraded: %v", *res.Score)
	}
}

func TestEditFillMatchOrder(t *testing.T) {
	b := newApp(t).browser()
	b.signIn("lecturer")
	path := "/api/banks/" + b.newBank("Văn") + "/questions"
	for _, tc := range []struct {
		kind, prompt, content, answer string
		draft, active                 *apiError
	}{
		{"fill_blank", twoBlanks, blankContent, blankAnswer, nil, nil},
		{"fill_blank", twoBlanks, blankContent, `{"blanks":{"1":["x"],"2":[" "]}}`, nil, errIncomplete},
		{"fill_blank", "Không có chỗ trống", blankContent, `{}`, nil, errIncomplete},
		{"fill_blank", twoBlanks, blankContent, `{"blanks":{"1":["` + strings.Repeat("á", 101) + `"]}}`, errInvalidRequest, errInvalidRequest},
		{"matching", "?", matchContent, matchAnswer, nil, nil},
		{"matching", "?", matchContent, `{"pairs":{"l1":"r1"}}`, nil, errIncomplete},
		{"matching", "?", matchContent, `{"pairs":{"l1":"l2"}}`, errInvalidRequest, errInvalidRequest},
		{"matching", "?", `{"left":[{"id":"l1","text":"1"}],"right":[]}`, `{}`, errInvalidRequest, errInvalidRequest},
		{"ordering", "?", orderContent, orderAnswer, nil, nil},
		{"ordering", "?", orderContent, `{"order":["i7","i3"]}`, errInvalidRequest, errInvalidRequest},
		{"ordering", "?", orderContent, `{"order":["i7","i3","i3"]}`, errInvalidRequest, errInvalidRequest},
		{"ordering", "?", strings.Replace(orderContent, "đầu", " ", 1), orderAnswer, nil, errIncomplete},
	} {
		for status, want := range map[string]*apiError{"draft": tc.draft, "active": tc.active} {
			body := typedBody(tc.kind, status, tc.prompt, tc.content, tc.answer)
			if want == nil {
				b.call("POST", path, body, 200, nil)
			} else {
				b.fail("POST", path, body, want)
			}
		}
	}
}
