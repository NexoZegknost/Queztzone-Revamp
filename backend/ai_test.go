package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestCleanAIText(t *testing.T) {
	for text, want := range map[string]string{
		"<think>\nhmm\n</think>\n Vì \\(x=1\\).": "Vì $x=1$.",
		"!![x](https://example.com/a.png)":       "[x](https://example.com/a.png)",
		"!\x00![x](https://example.com/a.png)":   "[x](https://example.com/a.png)",
		"!\x00[x](https://example.com/a.png)":    "[x](https://example.com/a.png)",
		"![x](https://example.com/a.png)":        "[x](https://example.com/a.png)",
		`\[\frac12\]`:                            `$$\frac12$$`,
		`$\begin{matrix}1\\[2pt]2\end{matrix}$`:  `$\begin{matrix}1\\[2pt]2\end{matrix}$`,
	} {
		if got := cleanAIText(text); got != want {
			t.Errorf("%q: got %q, want %q", text, got, want)
		}
	}
}

func TestParseSuggestions(t *testing.T) {
	const good = "[[CÂU]]\r\nTính $\\frac{4}{2}$\n[[SAI]]\n1\n [[ĐÚNG]] \n2\n[[GIẢI THÍCH]]\nChia.\n\nXong.\n"
	got := parseSuggestions("Đây là câu hỏi:\n[[SAI]]\nx\n"+good+
		"[[CÂU]]\nKhông có đáp án\n[[SAI]]\n1\n[[SAI]]\n2\n"+
		"[[CÂU]]\nHai đáp án\n[[ĐÚNG]]\n1\n[[ĐÚNG]]\n2\n", false)
	if len(got) != 1 {
		t.Fatalf("got %d questions: %+v", len(got), got)
	}
	q := got[0]
	const content = `{"fixedOrder":false,"multiple":false,"options":[{"id":"o1","text":"1"},{"id":"o2","text":"2"}]}`
	if q.Prompt != `Tính $\frac{4}{2}$` || q.Explanation != "Chia.\n\nXong." ||
		string(q.Content) != content || string(q.Answer) != `{"correct":["o2"]}` {
		t.Errorf("got %s %s %+v", q.Content, q.Answer, q)
	}
	got = parseSuggestions(strings.Replace(good, "SAI", "ĐÚNG", 1), true)
	if len(got) != 1 || string(got[0].Answer) != `{"correct":["o1","o2"]}` {
		t.Errorf("several right answers: got %+v", got)
	}
}

// withAI runs a second server on the same database, with a fake provider that sends back reply.
func (a app) withAI(status *int, reply *string) (app, *[]string) {
	sent := &[]string{}
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer secret" {
			a.Errorf("provider got %s %s", r.URL, r.Header)
		}
		raw, _ := io.ReadAll(r.Body)
		*sent = append(*sent, string(raw))
		w.WriteHeader(*status)
		json.NewEncoder(w).Encode(map[string]any{"choices": []any{
			map[string]any{"finish_reason": "stop", "message": map[string]string{"role": "assistant", "content": *reply}},
		}})
	}))
	a.Cleanup(provider.Close)
	handler, err := routes(a.db, "http://localhost:3000", imageStore{}, nil, &aiClient{provider.URL + "/v1", "secret", "test-model"}, logMail, "")
	if err != nil {
		a.Fatal(err)
	}
	srv := httptest.NewServer(handler)
	a.Cleanup(srv.Close)
	a.url = srv.URL
	return a, sent
}

func TestAISuggestions(t *testing.T) {
	plain := newApp(t)
	off := plain.browser()
	off.fail("GET", "/api/ai", "", errNotSignedIn)
	off.signIn("lecturer")
	var ai struct{ Enabled bool }
	if off.call("GET", "/api/ai", "", 200, &ai); ai.Enabled {
		t.Error("AI is on without a provider")
	}
	question := questionBody("Tính $1+1$", "draft", `,"group":{"prompt":"Đoạn chung"}`)
	off.fail("POST", "/api/ai/explanation", question, errAIOff)

	status, reply := 200, `Vì \(1+1=2\).`
	a, sent := plain.withAI(&status, &reply)
	learner := a.browser()
	learner.signIn("learner")
	learner.fail("POST", "/api/ai/explanation", question, errLecturerOnly)

	b := a.browser()
	id := b.signIn("lecturer")
	if b.call("GET", "/api/ai", "", 200, &ai); !ai.Enabled {
		t.Error("AI is off with a provider")
	}
	b.fail("POST", "/api/ai/explanation", questionBody(" ", "draft", ""), errIncomplete)
	b.fail("POST", "/api/ai/explanation", questionBody(strings.Repeat("ă", maxAIQuestion), "draft", ""), errAITooLong)
	if len(*sent) != 0 {
		t.Fatalf("refused requests reached the provider: %q", *sent)
	}
	var explained struct{ Explanation string }
	if b.call("POST", "/api/ai/explanation", question, 200, &explained); explained.Explanation != "Vì $1+1=2$." {
		t.Errorf("explanation: %q", explained.Explanation)
	}
	var request struct {
		Model    string
		Stream   *bool
		Messages []struct{ Role, Content string }
	}
	if err := json.Unmarshal([]byte((*sent)[0]), &request); err != nil {
		t.Fatal(err)
	}
	const want = "[[PHẦN DÙNG CHUNG]]\nĐoạn chung\n[[CÂU]]\nTính $1+1$\n[[SAI]]\n1\n[[ĐÚNG]]\n2\n"
	if request.Model != "test-model" || request.Stream == nil || *request.Stream || len(request.Messages) != 2 || request.Messages[1].Content != want {
		t.Errorf("provider got %+v", request)
	}

	reply = "[[CÂU]]\n1+2?\n[[ĐÚNG]]\n3\n[[SAI]]\n4\n[[GIẢI THÍCH]]\nCộng."
	var similar struct{ Questions []suggestion }
	if b.call("POST", "/api/ai/similar", question, 200, &similar); len(similar.Questions) != 1 || similar.Questions[0].Prompt != "1+2?" {
		t.Errorf("similar: %+v", similar)
	}
	reply = "Xin lỗi"
	b.fail("POST", "/api/ai/similar", question, errAIFailed)
	status = 500
	b.fail("POST", "/api/ai/explanation", question, errAIFailed)

	status = 200
	a.exec(`update public.ai_requests set requested_at = now() - interval '2 days'`)
	a.exec(`insert into public.ai_requests (user_id) select $1::uuid from generate_series(2, $2::int)`, id, aiUserLimit)
	b.call("POST", "/api/ai/explanation", question, 200, nil) // the last one, old requests do not count
	b.fail("POST", "/api/ai/explanation", question, errAILimit)
	other := a.browser()
	other.signIn("lecturer")
	other.call("POST", "/api/ai/explanation", question, 200, nil)
	a.exec(`insert into public.ai_requests (user_id) select $1::uuid from generate_series(1, $2::int)`, id, aiSiteLimit)
	other.fail("POST", "/api/ai/explanation", question, errAILimit)
}
