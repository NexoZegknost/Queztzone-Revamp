package main

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
)

// signIn creates an account with a session and returns its id. It does not go through Google.
func (b browser) signIn(role string) (userID string) {
	b.Helper()
	sub := rand.Text()
	token, _, err := (&server{db: b.db}).createSession(context.Background(),
		googleAccount{Sub: sub, Email: sub + "@example.com", Name: "Bình"})
	if err != nil {
		b.Fatal(err)
	}
	err = b.db.QueryRow(context.Background(), `update public.users set role = $2 where google_sub = $1
		returning id::text`, sub, role).Scan(&userID)
	if err != nil {
		b.Fatal(err)
	}
	b.useSession(token)
	return userID
}

func (b browser) useSession(token string) {
	home, _ := url.Parse(b.url)
	b.http.Jar.SetCookies(home, []*http.Cookie{{Name: "session", Value: token, Path: "/"}})
}

func (b browser) sessionToken() string {
	home, _ := url.Parse(b.url)
	for _, c := range b.http.Jar.Cookies(home) {
		if c.Name == "session" {
			return c.Value
		}
	}
	return ""
}

// fakeGoogle signs id tokens like Google does and checks PKCE. change edits the claims before they are signed.
type fakeGoogle struct {
	*httptest.Server
	change func(claims map[string]any)
}

func newFakeGoogle(t *testing.T) (*fakeGoogle, *googleAuth) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	encode := base64.RawURLEncoding.EncodeToString
	g := &fakeGoogle{change: func(map[string]any) {}}
	mux := http.NewServeMux()
	// The code carries what the token step needs.
	mux.HandleFunc("GET /auth", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		code := encode([]byte(url.Values{"nonce": q["nonce"], "challenge": q["code_challenge"]}.Encode()))
		http.Redirect(w, r, q.Get("redirect_uri")+"?"+url.Values{"code": {code}, "state": q["state"]}.Encode(), 302)
	})
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		raw, _ := base64.RawURLEncoding.DecodeString(r.FormValue("code"))
		code, _ := url.ParseQuery(string(raw))
		if sum := sha256.Sum256([]byte(r.FormValue("code_verifier"))); encode(sum[:]) != code.Get("challenge") {
			http.Error(w, `{"error":"invalid_grant"}`, 400)
			return
		}
		claims := map[string]any{
			"iss": g.URL, "aud": "client", "sub": "google-1", "exp": time.Now().Add(time.Hour).Unix(),
			"iat": time.Now().Unix(), "nonce": code.Get("nonce"),
			"email": "an@example.com", "email_verified": true, "name": "Nguyễn An",
		}
		g.change(claims)
		payload, _ := json.Marshal(claims)
		token := encode([]byte(`{"alg":"RS256","kid":"1"}`)) + "." + encode(payload)
		sum := sha256.Sum256([]byte(token))
		signature, _ := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, sum[:])
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{
			"access_token": "x", "token_type": "Bearer", "id_token": token + "." + encode(signature)})
	})
	mux.HandleFunc("GET /keys", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintf(w, `{"keys":[{"kty":"RSA","kid":"1","alg":"RS256","use":"sig","n":"%s","e":"%s"}]}`,
			encode(key.N.Bytes()), encode(big.NewInt(int64(key.E)).Bytes()))
	})
	g.Server = httptest.NewServer(mux)
	t.Cleanup(g.Close)
	return g, newGoogleAuth(oidc.ProviderConfig{
		IssuerURL: g.URL, AuthURL: g.URL + "/auth", TokenURL: g.URL + "/token", JWKSURL: g.URL + "/keys",
		Algorithms: []string{"RS256"},
	}, "client", "secret", "http://localhost:3000")
}

// get does not follow the redirect and returns where it goes.
func (b browser) get(path string) string {
	b.Helper()
	client := *b.http
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	if strings.HasPrefix(path, "/") {
		path = b.url + path
	}
	res, err := client.Get(path)
	if err != nil {
		b.Fatal(err)
	}
	res.Body.Close()
	return res.Header.Get("Location")
}

// google goes to Google and back, up to the callback path that Google sends the browser to.
func (b browser) google(next string) (callback string) {
	b.Helper()
	back := b.get(b.get("/auth/google?next=" + url.QueryEscape(next)))
	return strings.TrimPrefix(back, "http://localhost:3000")
}

func TestSignIn(t *testing.T) {
	google, auth := newFakeGoogle(t)
	a := newAppWithGoogle(t, auth)
	b := a.browser()
	b.fail("GET", "/api/me", "", errNotSignedIn)

	if to := b.get(b.google("/de/EX-1?a=1")); to != "/welcome?next=%2Fde%2FEX-1%3Fa%3D1" {
		t.Errorf("first sign-in goes to %q", to)
	}
	var me user
	if b.call("GET", "/api/me", "", 200, &me); me.Name != "Nguyễn An" || me.Role != "learner" {
		t.Errorf("me: %+v", me)
	}
	if me.Onboarded || *me.Email != "an@example.com" || me.Username != nil {
		t.Errorf("new account: %+v", me)
	}
	b.fail("PUT", "/api/me", `{"name":"An","role":"learner","email":""}`, errInvalidEmail)
	b.call("PUT", "/api/me", `{"name":" Cô An ","role":"lecturer","email":"an@example.com"}`, 200, nil)
	b.fail("PUT", "/api/me", `{"name":"An","role":"learner","email":"an@example.com"}`, errInvalidRequest)
	b.fail("PUT", "/api/me/password", `{"current":"","password":"mật khẩu 1"}`, errInvalidRequest)
	if b.call("GET", "/api/me", "", 200, &me); me.Role != "lecturer" {
		t.Errorf("me: %+v", me)
	}

	token := b.sessionToken()
	b.call("POST", "/auth/logout", "", 200, nil)
	b.useSession(token) // the old cookie must be dead too
	b.fail("GET", "/api/me", "", errNotSignedIn)

	// Google does not overwrite what the user edited here.
	google.change = func(c map[string]any) { c["email"] = "moi@example.com"; delete(c, "name") }
	if to := b.get(b.google("/x")); to != "/x" {
		t.Errorf("second sign-in goes to %q", to)
	}
	if b.call("GET", "/api/me", "", 200, &me); me.Name != "Cô An" || *me.Email != "an@example.com" || me.Role != "lecturer" || !me.Onboarded {
		t.Errorf("me: %+v", me)
	}
	a.exec(`update public.sessions set expires_at = now()`)
	b.fail("GET", "/api/me", "", errNotSignedIn)
	b.fail("PUT", "/api/me", "", errNotSignedIn)
}

func TestSignInRefused(t *testing.T) {
	google, auth := newFakeGoogle(t)
	a := newAppWithGoogle(t, auth)
	b := a.browser()
	const failed = "/login?error=failed&next=%2Fx"

	if to := a.browser().get(b.google("/x")); to != "/login?error=failed&next=%2F" {
		t.Errorf("callback in another browser goes to %q", to)
	}
	callback := b.google("/x")
	if to := b.get(strings.Replace(callback, "state=", "state=0", 1)); to != failed {
		t.Errorf("wrong state goes to %q", to)
	}
	if to := b.get(callback); to != "/login?error=failed&next=%2F" {
		t.Errorf("the temporary cookie was used twice: %q", to)
	}
	b.google("/x")
	first := b.google("/x")
	state := first[strings.Index(first, "state="):]
	if to := b.get("/auth/google/callback?error=access_denied&" + state); to != "/login?error=cancelled&next=%2Fx" {
		t.Errorf("cancelled sign-in goes to %q", to)
	}
	for claim, value := range map[string]any{
		"nonce": "other", "aud": "other", "iss": "https://evil.example", "exp": 1, "email_verified": false, "email": "",
	} {
		google.change = func(c map[string]any) { c[claim] = value }
		if to := b.get(b.google("/x")); to != failed {
			t.Errorf("%s = %v goes to %q", claim, value, to)
		}
	}
	b.fail("GET", "/api/me", "", errNotSignedIn)

	if to := newApp(t).browser().get("/auth/google?next=/x"); to != "/login?error=not_configured&next=%2Fx" {
		t.Errorf("without a client id: %q", to)
	}
}

func TestSafeNext(t *testing.T) {
	for next, want := range map[string]string{
		"/de/EX-1?a=1#b": "/de/EX-1?a=1#b", "": "/", "x": "/", "https://evil.example": "/",
		"//evil.example": "/", `/\evil.example`: "/", "/\t/evil.example": "/",
	} {
		if got := safeNext(next); got != want {
			t.Errorf("safeNext(%q) = %q, want %q", next, got, want)
		}
	}
}

func TestLecturerCheck(t *testing.T) {
	a := newApp(t)
	s := &server{db: a.db}
	for role, want := range map[string]error{"": errNotSignedIn, "learner": errLecturerOnly, "lecturer": nil} {
		b := a.browser()
		r := httptest.NewRequest("GET", "/", nil)
		id := ""
		if role != "" {
			id = b.signIn(role)
			r.AddCookie(&http.Cookie{Name: "session", Value: b.sessionToken()})
		}
		u, err := s.lecturer(r)
		if err != want || err == nil && u.ID != id {
			t.Errorf("role %q: %+v, %v", role, u, err)
		}
	}
}

func TestAccountAttempt(t *testing.T) {
	a := newApp(t)
	const path = "/api/exams/" + sampleCode
	a.exec(`update public.exams set allow_guests = false, max_attempts = 2 where code = $1`, sampleCode)
	b := a.browser()
	b.fail("POST", path+"/attempts", `{"name":"An"}`, errSignIn)
	b.signIn("learner")

	// Two clicks start one attempt.
	var wg sync.WaitGroup
	for range 5 {
		wg.Go(func() {
			res, err := b.http.Post(a.url+path+"/attempts", "application/json", strings.NewReader(`{}`))
			if err != nil || res.StatusCode != 201 {
				t.Errorf("start: %v, %v", res, err)
			}
		})
	}
	wg.Wait()
	var info struct {
		AttemptsUsed *int
		Attempt      *attemptSummary
	}
	if b.call("GET", path, "", 200, &info); *info.AttemptsUsed != 1 || info.Attempt.Guest || info.Attempt.LearnerName != "Bình" {
		t.Errorf("info: %d, %+v", *info.AttemptsUsed, info.Attempt)
	}

	// The session is enough on another device, and nobody else gets in.
	other := a.browser()
	other.useSession(b.sessionToken())
	paper := other.open(sampleCode, client1, device1)
	if paper.Attempt.ResumeCode != nil {
		t.Error("an account got a resume code")
	}
	other.call("PUT", path+"/attempt", saveBody(client1, 1, a.answers(paper.Attempt.Questions)...), 200, nil)
	stranger := a.browser()
	stranger.fail("GET", path+"/attempt/result", "", errNoAttempt)
	stranger.signIn("learner")
	stranger.fail("GET", path+"/attempt/result", "", errNoAttempt)
	var attemptID string
	if err := a.db.QueryRow(context.Background(), `select id::text from public.attempts`).Scan(&attemptID); err != nil {
		t.Fatal(err)
	}
	examURL, _ := url.Parse(a.url + path)
	stranger.http.Jar.SetCookies(examURL, []*http.Cookie{{Name: "attempt", Value: attemptID, Path: path}})
	stranger.fail("GET", path+"/attempt/result", "", errNoAttempt)

	b.call("POST", path+"/attempt/submit", saveBody(client1, 1), 200, nil)
	b.call("GET", path+"/attempt/result", "", 200, nil)
	b.start(sampleCode, `{}`)
	b.fail("GET", path+"/attempt/result", "", errNotSubmitted) // the new attempt, not the old result

	// An attempt that ran out of time is submitted and counts.
	a.exec(`update public.attempts set started_at = now() - interval '2 hours' where submitted_at is null`)
	b.fail("POST", path+"/attempts", `{}`, errAttemptsUsed)
}

func TestGuestSignsInMidway(t *testing.T) {
	a := newApp(t)
	const path = "/api/exams/" + sampleCode
	b := a.browser()
	b.start(sampleCode, `{"name":"Khách"}`)
	b.signIn("learner")
	var info examInfo
	if b.call("GET", path, "", 200, &info); !info.Attempt.Guest {
		t.Errorf("not shown as a guest attempt: %+v", info.Attempt)
	}
	if paper := b.open(sampleCode, client1, device1); paper.Attempt.LearnerName != "Khách" {
		t.Errorf("the guest attempt is lost: %+v", paper)
	}
	b.call("POST", path+"/attempt/submit", saveBody(client1, 1), 200, nil)
	var res result
	if b.call("GET", path+"/attempt/result", "", 200, &res); res.LearnerName != "Khách" {
		t.Errorf("result of %q", res.LearnerName)
	}
	b.start(sampleCode, `{}`)
	if paper := b.open(sampleCode, client1, device1); paper.Attempt.LearnerName != "Bình" {
		t.Errorf("attempt of %q", paper.Attempt.LearnerName)
	}
}

func TestSplitDraw(t *testing.T) {
	a := newApp(t)
	const path = "/api/exams/" + sampleCode
	a.exec(`delete from public.package_parts where position = 2`)
	a.exec(`update public.package_parts set type = null, draw = 'split', draw_count = 3, group_size = null, chapter_id = null,
		level = null where position = 1`)
	var singles int
	if err := a.db.QueryRow(context.Background(), `select count(*) from public.questions
		where group_id is null and status = 'active'`).Scan(&singles); err != nil {
		t.Fatal(err)
	}
	a.browser().fail("POST", path+"/attempts", `{"name":"An"}`, errSignIn)
	b := a.browser()
	b.signIn("learner")
	for range singles / 3 {
		b.start(sampleCode, `{}`)
		b.open(sampleCode, client1, device1)
		b.call("POST", path+"/attempt/submit", saveBody(client1, 1), 200, nil)
	}
	var drawn, different int
	if err := a.db.QueryRow(context.Background(), `select count(*), count(distinct question_id)
		from public.attempt_questions`).Scan(&drawn, &different); err != nil {
		t.Fatal(err)
	}
	if drawn != singles/3*3 || different != drawn {
		t.Errorf("%d questions drawn, %d different", drawn, different)
	}
	b.fail("POST", path+"/attempts", `{}`, errNoNewQuestions)
	c := a.browser() // someone else starts from the whole bank
	c.signIn("learner")
	c.start(sampleCode, `{}`)
}
