package main

import (
	"net/http"
	"regexp"
	"strings"
	"sync"
	"testing"

	"golang.org/x/text/unicode/norm"
)

func (b browser) me() (u user) {
	b.Helper()
	b.call("GET", "/api/me", "", 200, &u)
	return u
}

func (a app) emails() []string {
	a.outbox.Lock()
	defer a.outbox.Unlock()
	sent := a.outbox.sent
	a.outbox.sent = nil
	return sent
}

// link returns the token of the only email sent since the last look.
func (a app) link(to, page string) string {
	a.Helper()
	sent := a.emails()
	if len(sent) != 1 || !strings.HasPrefix(sent[0], to+"\n") {
		a.Fatalf("want one email to %s, got %q", to, sent)
	}
	found := regexp.MustCompile(page + `#(\w+)`).FindStringSubmatch(sent[0])
	if found == nil {
		a.Fatalf("no %s link in %q", page, sent[0])
	}
	return found[1]
}

func TestPasswordHash(t *testing.T) {
	hash := hashPassword("mật khẩu 1")
	if !checkPassword(hash, "mật khẩu 1") || !checkPassword(hash, norm.NFD.String("mật khẩu 1")) {
		t.Error("the right password is refused")
	}
	if checkPassword(hash, "mật khẩu 2") || checkPassword(hash, "") || checkPassword("", "") {
		t.Error("a wrong password is accepted")
	}
	if hash == hashPassword("mật khẩu 1") {
		t.Error("no salt")
	}
}

func TestRegister(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	for body, want := range map[string]*apiError{
		`{"username":"an","password":"12345678"}`:                               errInvalidUsername,
		`{"username":"nguyễn an","password":"12345678"}`:                        errInvalidUsername,
		`{"username":"an@example.com","password":"12345678"}`:                   errInvalidUsername,
		`{"username":"nguyenan","password":"1234567"}`:                          errWeakPassword,
		`{"username":"nguyenan","password":"NguyenAn"}`:                         errWeakPassword,
		`{"username":"nguyenan","password":"` + strings.Repeat("a", 129) + `"}`: errWeakPassword,
	} {
		b.fail("POST", "/api/register", body, want)
	}
	b.call("POST", "/api/register", `{"username":" Nguyen.An ","password":"mật khẩu 1"}`, 200, nil)
	if me := b.me(); *me.Username != "nguyen.an" || me.Name != "nguyen.an" || me.Role != "learner" || me.Onboarded || me.Email != nil {
		t.Errorf("me: %+v", me)
	}
	if days := a.text(`select round(extract(epoch from expires_at - now()) / 86400)::text from public.sessions`); days != "30" {
		t.Errorf("the session lasts %s days", days)
	}
	if hash := a.text(`select password_hash from public.users where username = 'nguyen.an'`); !strings.HasPrefix(hash, "$argon2id$v=19$m=19456,t=2,p=1$") {
		t.Errorf("stored as %q", hash)
	}
	a.browser().fail("POST", "/api/register", `{"username":"NGUYEN.AN","password":"mật khẩu 2"}`, errUsernameTaken)

	c := a.browser()
	c.fail("POST", "/api/login", `{"username":"nguyen.an","password":"mật khẩu 2"}`, errWrongPassword)
	c.fail("POST", "/api/login", `{"username":"khongco","password":"mật khẩu 1"}`, errWrongPassword)
	c.fail("GET", "/api/me", "", errNotSignedIn)
	c.call("POST", "/api/login", `{"username":"Nguyen.An","password":"mật khẩu 1"}`, 200, nil)
	c.me()
}

func TestLoginLimit(t *testing.T) {
	a := newApp(t)
	a.browser().call("POST", "/api/register", `{"username":"binh","password":"mật khẩu 1"}`, 200, nil)
	const right, wrong = `{"username":"binh","password":"mật khẩu 1"}`, `{"username":"binh","password":"mật khẩu 2"}`
	b := a.browser()
	for range 2 { // signing in resets the count
		for range 9 {
			b.fail("POST", "/api/login", wrong, errWrongPassword)
		}
		b.call("POST", "/api/login", right, 200, nil)
	}
	// Parallel guesses do not get past the limit.
	var wg sync.WaitGroup
	var lock sync.Mutex
	count := map[int]int{}
	for range 25 {
		wg.Go(func() {
			res, err := http.Post(a.url+"/api/login", "application/json", strings.NewReader(wrong))
			if err != nil {
				t.Error(err)
				return
			}
			res.Body.Close()
			lock.Lock()
			count[res.StatusCode]++
			lock.Unlock()
		})
	}
	wg.Wait()
	if count[401] != 10 || count[429] != 15 {
		t.Errorf("answers: %v", count)
	}
	b.fail("POST", "/api/login", right, errSlowDown)
	a.exec(`update public.recent_tries set expires_at = now()`)
	b.call("POST", "/api/login", right, 200, nil)
}

func TestAccountEmail(t *testing.T) {
	resetWait = 0
	a := newApp(t)
	b := a.browser()
	b.call("POST", "/api/register", `{"username":"chi","password":"mật khẩu 1"}`, 200, nil)
	b.fail("PUT", "/api/me", `{"name":" ","role":"learner"}`, errInvalidName)
	b.fail("PUT", "/api/me", `{"name":"Chi","role":"admin"}`, errInvalidRequest)
	b.fail("PUT", "/api/me", `{"name":"Chi","role":"learner","email":"chi"}`, errInvalidEmail)
	b.call("PUT", "/api/me", `{"name":"Trần Chi","role":"lecturer","email":"Chi@x.vn"}`, 200, nil)
	if me := b.me(); me.Name != "Trần Chi" || me.Role != "learner" || deref(me.LecturerRequest) != "pending" || !me.Onboarded || me.Email != nil || *me.PendingEmail != "Chi@x.vn" {
		t.Errorf("me: %+v", me)
	}
	token := a.link("Chi@x.vn", "/confirm-email")

	// Nobody has confirmed the address, so it cannot reset the password.
	guest := a.browser()
	guest.fail("POST", "/api/password/forgot", `{"email":"chi"}`, errInvalidEmail)
	guest.call("POST", "/api/password/forgot", `{"email":"chi@x.vn"}`, 200, nil)
	if sent := a.emails(); len(sent) != 0 {
		t.Fatalf("sent to an unconfirmed address: %q", sent)
	}
	guest.fail("POST", "/api/password/reset", `{"token":"`+token+`","password":"mật khẩu 9"}`, errLinkExpired)
	b.call("PUT", "/api/me", `{"name":"Trần Chi","role":"lecturer","email":"chi@x.vn"}`, 200, nil) // same address, the link still works
	guest.call("POST", "/api/email/confirm", `{"token":"`+token+`"}`, 200, nil)
	guest.fail("POST", "/api/email/confirm", `{"token":"`+token+`"}`, errLinkExpired)
	if me := b.me(); *me.Email != "Chi@x.vn" || me.PendingEmail != nil {
		t.Errorf("me: %+v", me)
	}

	// Another address needs the password. The old one counts until the new one is confirmed.
	b.fail("PUT", "/api/me", `{"name":"Chi","role":"lecturer","email":"moi@x.vn"}`, errWrongCurrentPassword)
	b.fail("PUT", "/api/me", `{"name":"Chi","role":"lecturer","email":""}`, errWrongCurrentPassword)
	b.call("PUT", "/api/me", `{"name":"Chi","role":"lecturer","email":"moi@x.vn","password":"mật khẩu 1"}`, 200, nil)
	confirm := a.link("moi@x.vn", "/confirm-email")
	guest.call("POST", "/api/password/forgot", `{"email":"chi@x.vn"}`, 200, nil)
	reset := a.link("Chi@x.vn", "/reset-password")
	guest.fail("POST", "/api/email/confirm", `{"token":"`+reset+`"}`, errLinkExpired)
	guest.call("POST", "/api/email/confirm", `{"token":"`+confirm+`"}`, 200, nil)
	guest.fail("POST", "/api/password/reset", `{"token":"`+reset+`","password":"mật khẩu 9"}`, errLinkExpired)
}

func TestResetPassword(t *testing.T) {
	resetWait = 0
	a := newApp(t)
	b := a.browser()
	b.call("POST", "/api/register", `{"username":"dung","password":"mật khẩu 1"}`, 200, nil)
	a.exec(`update public.users set email = 'dung@x.vn' where username = 'dung'`)
	guest := a.browser()
	forgot := func() string {
		guest.call("POST", "/api/password/forgot", `{"email":"DUNG@x.vn"}`, 200, nil)
		return a.link("dung@x.vn", "/reset-password")
	}
	first, second := forgot(), forgot()
	guest.fail("POST", "/api/password/reset", `{"token":"`+first+`","password":"ngan"}`, errWeakPassword)
	guest.call("POST", "/api/password/reset", `{"token":"`+first+`","password":"mật khẩu 2"}`, 200, nil)
	guest.me()
	b.fail("GET", "/api/me", "", errNotSignedIn)
	for _, used := range []string{first, second, "", "x"} {
		b.fail("POST", "/api/password/reset", `{"token":"`+used+`","password":"mật khẩu 3"}`, errLinkExpired)
	}
	b.fail("POST", "/api/login", `{"username":"dung","password":"mật khẩu 1"}`, errWrongPassword)
	b.call("POST", "/api/login", `{"username":"dung","password":"mật khẩu 2"}`, 200, nil)

	// Changing the password ends the other sessions and the links.
	late := forgot()
	b.fail("PUT", "/api/me/password", `{"current":"mật khẩu 1","password":"mật khẩu 3"}`, errWrongCurrentPassword)
	b.fail("PUT", "/api/me/password", `{"current":"mật khẩu 2","password":"dung"}`, errWeakPassword)
	b.call("PUT", "/api/me/password", `{"current":"mật khẩu 2","password":"mật khẩu 3"}`, 200, nil)
	b.me()
	guest.fail("GET", "/api/me", "", errNotSignedIn)
	guest.fail("POST", "/api/password/reset", `{"token":"`+late+`","password":"mật khẩu 4"}`, errLinkExpired)
	guest.fail("POST", "/api/password/forgot", `{"email":"dung@x.vn"}`, errSlowDown) // the fourth in an hour

	a.exec(`delete from public.recent_tries`)
	late = forgot()
	a.exec(`update public.email_tokens set expires_at = now()`)
	guest.fail("POST", "/api/password/reset", `{"token":"`+late+`","password":"mật khẩu 4"}`, errLinkExpired)

	// A Google account with the same address is named but gets no link.
	a.exec(`insert into public.users (google_sub, email, name) values ('g', 'google@x.vn', 'G')`)
	guest.call("POST", "/api/password/forgot", `{"email":"google@x.vn"}`, 200, nil)
	if sent := a.emails(); len(sent) != 1 || strings.Contains(sent[0], "#") || !strings.Contains(sent[0], "Google") {
		t.Errorf("email to a Google account: %q", sent)
	}
	guest.call("POST", "/api/password/forgot", `{"email":"khongco@x.vn"}`, 200, nil)
	if sent := a.emails(); len(sent) != 0 {
		t.Errorf("email to a stranger: %q", sent)
	}
}

// Someone who knew the password must not get back in through an email they typed before it changed.
func TestNewPasswordDropsPendingEmail(t *testing.T) {
	resetWait = 0
	a := newApp(t)
	owner, thief := a.browser(), a.browser()
	owner.call("POST", "/api/register", `{"username":"giang","password":"mật khẩu 1"}`, 200, nil)
	a.exec(`update public.users set email = 'giang@x.vn', onboarded = true where username = 'giang'`)
	steal := func(password string) string {
		thief.call("POST", "/api/login", `{"username":"giang","password":"`+password+`"}`, 200, nil)
		thief.call("PUT", "/api/me", `{"name":"Giang","role":"learner","email":"trom@x.vn","password":"`+password+`"}`, 200, nil)
		return a.link("trom@x.vn", "/confirm-email")
	}
	check := func(link string) {
		t.Helper()
		thief.fail("POST", "/api/email/confirm", `{"token":"`+link+`"}`, errLinkExpired)
		if me := owner.me(); *me.Email != "giang@x.vn" || me.PendingEmail != nil {
			t.Errorf("me: %+v", me)
		}
	}
	link := steal("mật khẩu 1")
	owner.call("POST", "/api/password/forgot", `{"email":"giang@x.vn"}`, 200, nil)
	owner.call("POST", "/api/password/reset", `{"token":"`+a.link("giang@x.vn", "/reset-password")+`","password":"mật khẩu 2"}`, 200, nil)
	check(link)

	link = steal("mật khẩu 2")
	owner.call("PUT", "/api/me/password", `{"current":"mật khẩu 2","password":"mật khẩu 3"}`, 200, nil)
	check(link)
}
