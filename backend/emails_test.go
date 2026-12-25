package main

import (
	"bufio"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"io"
	"math/big"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/http"
	"net/mail"
	"os"
	"strings"
	"sync"
	"testing"
	"time"
)

type outbox struct {
	sync.Mutex
	sent []string // address, subject and body, one per line
	fail error
}

func (o *outbox) send(to mail.Address, subject, body string) error {
	o.Lock()
	defer o.Unlock()
	if o.fail != nil {
		return o.fail
	}
	o.sent = append(o.sent, to.Address+"\n"+subject+"\n"+body)
	return nil
}

// runEmails starts the job like the scheduler does and returns what it sent.
func (a app) runEmails(status int) []string {
	a.Helper()
	req, _ := http.NewRequest("POST", a.url+"/api/jobs/emails", nil)
	req.Header.Set("Authorization", "Bearer cron")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		a.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != status {
		a.Fatalf("email job: got %d, want %d", res.StatusCode, status)
	}
	a.outbox.Lock()
	defer a.outbox.Unlock()
	sent := a.outbox.sent
	a.outbox.sent = nil
	return sent
}

func (a app) wantEmails(want ...string) []string {
	a.Helper()
	sent := a.runEmails(200)
	if len(sent) != len(want) {
		a.Fatalf("sent %d emails, want %d: %q", len(sent), len(want), sent)
	}
	for i := range want {
		if !strings.Contains(sent[i], want[i]) {
			a.Fatalf("email %d is %s\nwant %s", i, sent[i], want[i])
		}
	}
	return sent
}

func (a app) text(sql string, args ...any) (value string) {
	a.Helper()
	if err := a.db.QueryRow(context.Background(), sql, args...).Scan(&value); err != nil {
		a.Fatal(err)
	}
	return value
}

// pauseSummaries keeps the daily summary out of a test, whatever the time of day.
func (a app) pauseSummaries() {
	a.exec(`update public.users set digest_sent_at = now() + interval '1 day'`)
}

// take submits the test without answering.
func (b browser) take(code string) {
	b.Helper()
	b.start(code, `{"name":"An","safekey":"","joinkey":""}`)
	b.open(code, client1, device1)
	b.call("POST", "/api/exams/"+code+"/attempt/submit", saveBody(client1, 1), 200, nil)
}

func TestEmailJobSecret(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.fail("POST", "/api/jobs/emails", "", errWrongSecret)
	open := &server{}
	req, _ := http.NewRequest("POST", "/", nil)
	req.Header.Set("Authorization", "Bearer ")
	if _, err := open.sendEmails(nil, req); err != errWrongSecret {
		t.Fatalf("without CRON_SECRET: %v", err)
	}
	open.cronSecret = "x"
	req.Header.Set("Authorization", "Bearer x")
	if _, err := open.sendEmails(nil, req); err != errNoMailServer {
		t.Fatalf("without a mail server: %v", err)
	}
}

func TestScoreEmail(t *testing.T) {
	a := newApp(t)
	a.exec(`update public.exams set title = E'Kiểm tra\nchương 1'`)
	b := a.browser()
	learner := b.signIn("learner")
	a.pauseSummaries()
	b.take(sampleCode)

	a.outbox.fail = errors.New("no connection")
	a.runEmails(500)
	a.outbox.fail = nil
	sent := a.wantEmails("@example.com\nKết quả: Kiểm tra chương 1\nChào Bình,\n\nBạn được ")
	if !strings.Contains(sent[0], "http://localhost:3000/bai-da-lam/"+a.text(`select id::text from public.attempts`)+"\n") ||
		!strings.Contains(sent[0], "http://localhost:3000/settings\n") {
		t.Fatal(sent[0])
	}
	a.wantEmails()

	// Several attempts share one email, however many runs there are at once.
	b.take(sampleCode)
	b.take(sampleCode)
	var wg sync.WaitGroup
	for range 4 {
		wg.Go(func() {
			req, _ := http.NewRequest("POST", a.url+"/api/jobs/emails", nil)
			req.Header.Set("Authorization", "Bearer cron")
			if res, err := http.DefaultClient.Do(req); err != nil || res.StatusCode != 200 {
				t.Errorf("concurrent run: %v %v", res, err)
			}
		})
	}
	wg.Wait()
	if len(a.outbox.sent) != 1 || !strings.Contains(a.outbox.sent[0], "chương 1\" 2 lượt:\n\n- ") ||
		!strings.Contains(a.outbox.sent[0], "http://localhost:3000/bai-da-lam\n") {
		t.Fatalf("%q", a.outbox.sent)
	}
	a.outbox.sent = nil

	// A refused email is not tried again.
	b.take(sampleCode)
	a.outbox.fail = fmt.Errorf("%w: no such user", errRefused)
	a.wantEmails()
	a.outbox.fail = nil
	a.wantEmails()

	// A hidden score waits for the end of the test, and the job submits what the learner left open.
	a.exec(`update public.exams set show_score = 'after_close', show_answers = 'never', closes_at = now() + interval '1 hour'
		where code = $1`, sampleCode)
	b.take(sampleCode)
	b.start(sampleCode, `{"name":"An","safekey":"","joinkey":""}`)
	a.wantEmails()
	a.exec(`update public.exams set opens_at = null, closes_at = now() - interval '1 minute' where code = $1`, sampleCode)
	a.wantEmails("2 lượt")

	a.exec(`alter table public.attempts drop constraint attempts_check4`) // only practice attempts can be retries
	for _, off := range []string{
		`update public.exams set email_scores = false`,
		`update public.exams set email_scores = true; update public.users set email_notifications = false`,
		`update public.users set email_notifications = true; update public.attempts set retry_of = (select id from public.attempts limit 1)`,
		`update public.attempts set retry_of = null, submitted_at = now() - interval '3 days', started_at = now() - interval '4 days';
		 update public.exams set closes_at = now() - interval '3 days'`,
	} {
		for _, sql := range strings.Split(off, ";") {
			a.exec(sql)
		}
		a.exec(`update public.attempts set result_emailed_at = null where learner_id = $1::uuid`, learner)
		a.wantEmails()
	}
	a.exec(`update public.attempts set submitted_at = now()`)
	a.wantEmails("Kết quả: ")

	// Nothing from before the feature existed is sent.
	a.exec(`update public.attempts set result_emailed_at = null`)
	sql, err := os.ReadFile("migrations/0004_email_start.sql")
	if err != nil {
		t.Fatal(err)
	}
	conn, err := a.db.Acquire(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	_, err = conn.Conn().PgConn().Exec(context.Background(), string(sql)).ReadAll()
	conn.Release() // the job below needs a connection, and the pool may have only one
	if err != nil {
		t.Fatal(err)
	}
	a.wantEmails()
}

func TestInvitations(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	settings := newSettings()
	settings.Title, settings.Access, settings.RequireJoinkey = "Chương 1", "private", true
	key := "bí mật"
	settings.Safekey = &key
	var exam struct{ ID string }
	b.call("POST", "/api/manage/exams", toJSON(settings), 200, &exam)
	a.pauseSummaries()
	path := "/api/manage/exams/" + exam.ID + "/invitations"
	type listed struct {
		Invitations []invitation
		LeftToday   int
	}
	list := func() (l listed) {
		b.call("GET", path, "", 200, &l)
		return l
	}
	status := func(want ...string) {
		t.Helper()
		got := []string{}
		for _, i := range list().Invitations {
			got = append(got, i.Status)
		}
		if fmt.Sprint(got) != fmt.Sprint(want) {
			t.Fatalf("status %v, want %v", got, want)
		}
	}

	for _, bad := range []string{"an", "an@x", "An <an@x.vn>", "a b@x.vn", "ân@x.vn", "a@x.vn\\r\\nRCPT TO:<b@x.vn>", ""} {
		b.call("POST", path, `{"emails":["ok@x.vn","`+bad+`"]}`, 400, nil)
	}
	var added struct{ Added int }
	b.call("POST", path, `{"emails":["an@x.vn"]}`, 200, nil)
	b.call("POST", path, `{"emails":[" AN@x.vn ","binh@x.vn","binh@x.vn"]}`, 200, &added)
	if added.Added != 1 {
		t.Fatalf("added %d", added.Added)
	}
	many := make([]string, 199)
	for i := range many {
		many[i] = fmt.Sprintf("p%d@x.vn", i)
	}
	b.fail("POST", path, toJSON(map[string]any{"emails": many}), errTooManyInvitations)

	a.wantEmails() // private
	status("waiting", "waiting")
	settings.Access = "restricted"
	b.call("PUT", "/api/manage/exams/"+exam.ID, toJSON(settings), 200, nil)
	sent := a.wantEmails("an@x.vn\nMời làm bài: Chương 1\nBình mời bạn", "binh@x.vn\n")
	anKey := a.text(`select joinkey from public.invitations where email = 'an@x.vn'`)
	id := a.text(`select id::text from public.invitations where email = 'an@x.vn'`)
	for _, want := range []string{"Mã làm bài của bạn: " + anKey, "cần mã khóa", "/invitations/" + id + "/decline\n", b.exam(exam.ID).Code} {
		if !strings.Contains(sent[0], want) {
			t.Fatalf("no %q in %s", want, sent[0])
		}
	}
	if strings.Contains(sent[0], key) {
		t.Fatal("the safekey is in the email")
	}
	if list().LeftToday != 98 {
		t.Fatalf("left today: %d", list().LeftToday)
	}

	var keys struct{ Joinkeys []joinkey }
	b.call("GET", "/api/manage/exams/"+exam.ID+"/joinkeys", "", 200, &keys)
	if len(keys.Joinkeys) != 2 || keys.Joinkeys[0].SentTo == nil {
		t.Fatalf("%+v", keys)
	}

	// Sending again keeps the joinkey.
	b.call("POST", "/api/manage/invitations/"+id+"/resend", "", 200, nil)
	status("waiting", "invited")
	a.wantEmails("Mã làm bài của bạn: " + anKey)

	// One reminder in the last day, not to someone who submitted with the joinkey.
	a.exec(`update public.exams set closes_at = now() + interval '20 hours' where id = $1::uuid`, exam.ID)
	a.wantEmails()
	a.exec(`update public.invitations set invited_at = now() - interval '13 hours'`)
	guest := a.browser()
	guest.start(b.exam(exam.ID).Code, fmt.Sprintf(`{"name":"An","safekey":%q,"joinkey":%q}`, key, anKey))
	guest.open(b.exam(exam.ID).Code, client1, device1)
	guest.call("POST", "/api/exams/"+b.exam(exam.ID).Code+"/attempt/submit", saveBody(client1, 1), 200, nil)
	a.wantEmails("binh@x.vn\nSắp hết hạn: Chương 1\n")
	a.wantEmails()
	status("submitted", "reminded")

	// Declining covers every test of this Lecturer and cannot be undone by deleting.
	id = a.text(`select id::text from public.invitations where email = 'binh@x.vn'`)
	a.browser().call("POST", "/api/invitations/"+id+"/decline", "", 200, nil)
	a.browser().fail("POST", "/api/invitations/"+device1+"/decline", "", errInvitationNotFound)
	b.fail("DELETE", "/api/manage/invitations/"+id, "", errDeclined)
	b.fail("POST", "/api/manage/invitations/"+id+"/resend", "", errDeclined)
	status("submitted", "declined")
	settings.Title = "Chương 2"
	var second struct{ ID string }
	b.call("POST", "/api/manage/exams", toJSON(settings), 200, &second)
	b.call("POST", "/api/manage/exams/"+second.ID+"/invitations", `{"emails":["binh@x.vn","chi@x.vn"]}`, 200, nil)
	a.wantEmails("chi@x.vn\n")

	// Deleting removes the unused joinkey.
	id = a.text(`select id::text from public.invitations where email = 'chi@x.vn'`)
	other := a.browser()
	other.signIn("lecturer")
	other.fail("DELETE", "/api/manage/invitations/"+id, "", errInvitationNotFound)
	other.fail("GET", path, "", errExamNotFound)
	b.call("DELETE", "/api/manage/invitations/"+id, "", 200, nil)
	if a.text(`select count(*)::text from public.joinkeys where exam_id = $1::uuid`, second.ID) != "0" {
		t.Fatal("the joinkey is still there")
	}

	// Limits count what was sent, not what is listed.
	a.exec(`insert into public.sent_emails (user_id, kind)
		select owner_id, 'invite' from public.exams, generate_series(1, 100) where id = $1::uuid`, second.ID)
	b.call("POST", "/api/manage/exams/"+second.ID+"/invitations", `{"emails":["dung@x.vn"]}`, 200, nil)
	a.wantEmails()
	a.exec(`update public.sent_emails set sent_at = now() - interval '3 days'`)
	a.exec(`insert into public.sent_emails (kind) select 'score' from generate_series(1, 400)`)
	a.wantEmails()
	if a.text(`select count(*)::text from public.sent_emails`) != "400" {
		t.Fatal("old rows are still there")
	}
	a.exec(`delete from public.sent_emails`)
	a.wantEmails("dung@x.vn\n")
}

func TestSummary(t *testing.T) {
	a := newApp(t)
	a.browser().take(sampleCode)
	a.exec(`update public.users set email_notifications = true, digest_sent_at = now() - interval '3 days'`)
	a.wantEmails() // submitted today
	a.exec(`update public.attempts set submitted_at = date_trunc('day', now(), 'Asia/Ho_Chi_Minh') - interval '1 second'`)
	yesterday := time.Now().In(vietnam).AddDate(0, 0, -1).Format("02/01/2006")
	if time.Now().In(vietnam).Hour() < 7 {
		a.wantEmails()
		return
	}
	a.outbox.fail = errors.New("no connection")
	a.runEmails(500)
	a.outbox.fail = nil
	sent := a.wantEmails("1 bài nộp mới ngày " + yesterday + "\nChào Giáo viên mẫu,\n\n- ")
	if !strings.Contains(sent[0], ": 1 bài\n") {
		t.Fatal(sent[0])
	}
	a.wantEmails()
}

func TestNotificationSwitch(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.fail("PUT", "/api/me/notifications", `{"enabled":false}`, errNotSignedIn)
	b.signIn("learner")
	b.fail("PUT", "/api/me/notifications", `{}`, errInvalidRequest)
	var me user
	b.call("PUT", "/api/me/notifications", `{"enabled":false}`, 200, nil)
	if b.call("GET", "/api/me", "", 200, &me); me.EmailNotifications {
		t.Fatal("still on")
	}
	a.exec(`update public.users set digest_sent_at = now() - interval '30 days'`)
	b.call("PUT", "/api/me/notifications", `{"enabled":true}`, 200, nil)
	if a.text(`select (digest_sent_at > now() - interval '1 minute')::text from public.users where name = 'Bình'`) != "true" {
		t.Fatal("the summary would cover the time emails were off")
	}
}

func TestEmailText(t *testing.T) {
	for value, want := range map[float64]string{8.5: "8,5", 10: "10", -1.25: "-1,25", 0: "0", -0.001: "0", 100: "100"} {
		if got := emailPoints(value); got != want {
			t.Errorf("%v: got %s, want %s", value, got, want)
		}
	}
	if got := emailText(strings.Repeat("ề", 200)); len([]rune(got)) != 100 {
		t.Errorf("%d characters", len([]rune(got)))
	}
}

// fakeMailServer speaks SMTP over TLS. replies replaces the answer to a command.
func fakeMailServer(t *testing.T, replies map[string]string) (mailer, <-chan string) {
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	template := &x509.Certificate{SerialNumber: big.NewInt(1), DNSNames: []string{"localhost"}, NotAfter: time.Now().Add(time.Hour)}
	der, err := x509.CreateCertificate(rand.Reader, template, template, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	cert, _ := x509.ParseCertificate(der)
	roots := x509.NewCertPool()
	roots.AddCert(cert)
	listener, err := tls.Listen("tcp", "127.0.0.1:0",
		&tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { listener.Close() })
	received := make(chan string, 1)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		in := bufio.NewReader(conn)
		io.WriteString(conn, "220 ready\r\n")
		for {
			line, err := in.ReadString('\n')
			if err != nil {
				return
			}
			command, _, _ := strings.Cut(strings.TrimSpace(line), " ")
			reply := map[string]string{"EHLO": "250-x\r\n250 AUTH PLAIN", "AUTH": "235 ok", "DATA": "354 go"}[command]
			if reply == "" {
				reply = "250 ok"
			}
			if replies[command] != "" {
				reply = replies[command]
			}
			io.WriteString(conn, reply+"\r\n")
			if strings.HasPrefix(reply, "354") {
				var email strings.Builder
				for {
					line, err := in.ReadString('\n')
					if err != nil || line == ".\r\n" {
						break
					}
					email.WriteString(strings.TrimPrefix(line, "."))
				}
				received <- email.String()
				io.WriteString(conn, "250 ok\r\n")
			}
		}
	}()
	_, port, _ := net.SplitHostPort(listener.Addr().String())
	return mailer{"localhost:" + port, "site@gmail.com", "secret", &tls.Config{RootCAs: roots}, 3 * time.Second}, received
}

func TestMailer(t *testing.T) {
	to := mail.Address{Name: "Nguyễn \"A\"\r\nBcc: x@evil.com", Address: "an@x.vn"}
	m, received := fakeMailServer(t, map[string]string{"QUIT": "500 late error"})
	if err := m.send(to, "Kết quả: Toán\r\nBcc: y@evil.com", "Bạn được 8,5/10 điểm.\n.\nhết\n"); err != nil {
		t.Fatal(err)
	}
	parsed, err := mail.ReadMessage(strings.NewReader(<-received))
	if err != nil {
		t.Fatal(err)
	}
	subject, _ := new(mime.WordDecoder).DecodeHeader(parsed.Header.Get("Subject"))
	body, _ := io.ReadAll(quotedprintable.NewReader(parsed.Body))
	if !strings.HasPrefix(subject, "Kết quả: Toán") || parsed.Header.Get("Bcc") != "" ||
		!strings.Contains(strings.ReplaceAll(string(body), "\r\n", "\n"), "8,5/10 điểm.\n.\nhết\n") {
		t.Fatalf("%v %q", parsed.Header, body)
	}

	for reply, dropped := range map[string]bool{
		"550 5.1.1 no such user": true, "450 4.2.1 try later": false, "550 5.4.5 daily limit exceeded": false,
	} {
		m, _ := fakeMailServer(t, map[string]string{"RCPT": reply})
		if err := m.send(to, "a", "b"); err == nil || errors.Is(err, errRefused) != dropped {
			t.Errorf("%s: %v", reply, err)
		}
	}
	m, _ = fakeMailServer(t, map[string]string{"AUTH": "535 5.7.8 wrong password"})
	if err := m.send(to, "a", "b"); err == nil || errors.Is(err, errRefused) {
		t.Errorf("wrong password: %v", err)
	}

	silent, _ := net.Listen("tcp", "127.0.0.1:0") // accepts and never answers
	defer silent.Close()
	m.addr, m.timeout = silent.Addr().String(), 200*time.Millisecond
	if err := m.send(to, "a", "b"); err == nil {
		t.Error("no time limit")
	}
}
