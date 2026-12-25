package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/mail"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/argon2"
	"golang.org/x/text/unicode/norm"
)

// The rules are in docs/auth-design.md.

var (
	errInvalidUsername      = &apiError{400, "invalid_username", "Tên đăng nhập dài 3 đến 30 ký tự, chỉ gồm chữ không dấu, số và các dấu . _ -"}
	errWeakPassword         = &apiError{400, "weak_password", "Mật khẩu dài 8 đến 128 ký tự và khác tên đăng nhập."}
	errInvalidEmail         = &apiError{400, "invalid_email", "Địa chỉ email không hợp lệ."}
	errWrongPassword        = &apiError{401, "wrong_password", "Tên đăng nhập hoặc mật khẩu không đúng."}
	errWrongCurrentPassword = &apiError{403, "wrong_current_password", "Mật khẩu hiện tại không đúng."}
	errUsernameTaken        = &apiError{409, "username_taken", "Tên đăng nhập này đã có người dùng."}
	errLinkExpired          = &apiError{410, "link_expired", "Liên kết đã dùng rồi hoặc hết hạn. Hãy yêu cầu gửi lại thư."}
	errSlowDown             = &apiError{429, "slow_down", "Bạn đã thử quá nhiều lần. Hãy đợi một lúc rồi thử lại."}
)

///////// Passwords /////////

const (
	hashMemory  = 19 * 1024 // KiB
	hashPasses  = 2
	hashThreads = 1
)

// hashing bounds the memory that many sign-ins at once can take.
var hashing = make(chan struct{}, 4)

func derive(password string, salt []byte, memory, passes uint32, threads uint8) []byte {
	hashing <- struct{}{}
	defer func() { <-hashing }()
	// The same accented letter can arrive as one or two code points, depending on the keyboard.
	return argon2.IDKey([]byte(norm.NFKC.String(password)), salt, passes, memory, threads, 32)
}

func hashPassword(password string) string {
	salt := make([]byte, 16)
	rand.Read(salt)
	key := derive(password, salt, hashMemory, hashPasses, hashThreads)
	encode := base64.RawStdEncoding.EncodeToString
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version, hashMemory, hashPasses, hashThreads, encode(salt), encode(key))
}

// checkPassword reads the cost from the hash, so that raising the constants keeps old passwords working.
func checkPassword(hash, password string) bool {
	parts := strings.Split(hash, "$")
	if len(parts) != 6 {
		return false
	}
	var memory, passes uint32
	var threads uint8
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &memory, &passes, &threads); err != nil {
		return false
	}
	salt, err1 := base64.RawStdEncoding.DecodeString(parts[4])
	want, err2 := base64.RawStdEncoding.DecodeString(parts[5])
	return err1 == nil && err2 == nil &&
		subtle.ConstantTimeCompare(derive(password, salt, memory, passes, threads), want) == 1
}

// noPassword is checked for unknown usernames, so that they take as long as a wrong password.
var noPassword = hashPassword(rand.Text())

var usernamePattern = regexp.MustCompile(`^[a-z0-9._-]{3,30}$`)

func cleanUsername(username string) string { return strings.ToLower(strings.TrimSpace(username)) }

func validPassword(password, username string) bool {
	length := utf8.RuneCountInString(password)
	return length >= 8 && length <= 128 && !strings.EqualFold(password, username)
}

///////// Limits /////////

// try records a try before its outcome is known, so that parallel guesses cannot pass the limit together.
func (s *server) try(ctx context.Context, key string, max int, window time.Duration) error {
	return pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `select pg_advisory_xact_lock(hashtextextended($1, 0))`, key); err != nil {
			return err
		}
		var tries int
		err := tx.QueryRow(ctx, `select count(*) from public.recent_tries where key = $1 and expires_at > now()`, key).Scan(&tries)
		if err != nil {
			return err
		}
		if tries >= max {
			return errSlowDown
		}
		_, err = tx.Exec(ctx, `insert into public.recent_tries (key, expires_at)
			values ($1, now() + make_interval(secs => $2))`, key, window.Seconds())
		return err
	})
}

// checkAccount limits guesses for one username from one address. A stranger cannot lock the owner out from elsewhere.
func (s *server) checkAccount(r *http.Request, username, hash, password string) (bool, error) {
	ctx, key := r.Context(), "login:"+username+":"+clientIP(r)
	if err := s.try(ctx, key, 10, 10*time.Minute); err != nil {
		return false, err
	}
	if !checkPassword(hash, password) {
		return false, nil
	}
	_, err := s.db.Exec(ctx, `delete from public.recent_tries where key = $1 or expires_at <= now()`, key)
	return true, err
}

///////// Register and sign in /////////

// newSession starts a session and returns the cookie value. Only its hash is stored.
func newSession(ctx context.Context, tx pgx.Tx, userID string) (string, error) {
	token := rand.Text()
	hash := sha256.Sum256([]byte(token))
	if _, err := tx.Exec(ctx, `delete from public.sessions where expires_at <= now()`); err != nil {
		return "", err
	}
	_, err := tx.Exec(ctx, `insert into public.sessions (token_hash, user_id, expires_at)
		values ($1, $2::uuid, now() + make_interval(days => $3))`, hash[:], userID, sessionDays)
	return token, err
}

func (s *server) setSession(w http.ResponseWriter, token string) {
	s.setCookie(w, "session", token, "/", sessionDays*24*3600)
}

type credentials struct{ Username, Password string }

func (s *server) register(w http.ResponseWriter, r *http.Request) (any, error) {
	var body credentials
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	username := cleanUsername(body.Username)
	if !usernamePattern.MatchString(username) {
		return nil, errInvalidUsername
	}
	if !validPassword(body.Password, username) {
		return nil, errWeakPassword
	}
	ctx := r.Context()
	if err := s.try(ctx, "register:"+clientIP(r), 300, 24*time.Hour); err != nil { // a whole school can share one address
		return nil, err
	}
	hash := hashPassword(body.Password)
	var token string
	err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var id string
		err := tx.QueryRow(ctx, `insert into public.users (username, password_hash, name, onboarded) values ($1, $2, $1, false)
			on conflict (username) do nothing returning id::text`, username, hash).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return errUsernameTaken
		}
		if err == nil {
			token, err = newSession(ctx, tx, id)
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	s.setSession(w, token)
	return struct{}{}, nil
}

func (s *server) login(w http.ResponseWriter, r *http.Request) (any, error) {
	var body credentials
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	username, ctx := cleanUsername(body.Username), r.Context()
	if !usernamePattern.MatchString(username) {
		return nil, errWrongPassword
	}
	if err := s.try(ctx, "login:"+clientIP(r), 300, 10*time.Minute); err != nil {
		return nil, err
	}
	var id string
	hash := noPassword
	err := s.db.QueryRow(ctx, `select id::text, password_hash from public.users where username = $1`, username).Scan(&id, &hash)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	ok, err := s.checkAccount(r, username, hash, body.Password)
	if err != nil {
		return nil, err
	}
	if !ok || id == "" {
		return nil, errWrongPassword
	}
	var token string
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		// The password may have changed while it was being checked.
		tag, err := tx.Exec(ctx, `select 1 from public.users where id = $1::uuid and password_hash = $2 for update`, id, hash)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return errWrongPassword
		}
		token, err = newSession(ctx, tx, id)
		return err
	})
	if err != nil {
		return nil, err
	}
	s.setSession(w, token)
	return struct{}{}, nil
}

///////// Profile /////////

type savedProfile struct {
	*user
	MailSent bool `json:"mailSent"`
}

// updateMe also ends the first step after registering.
// Asking for the role Lecturer only files a request, see docs/admin.md.
func (s *server) updateMe(_ http.ResponseWriter, r *http.Request) (any, error) {
	u, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Name, Role, Email, Password string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	name, email := strings.TrimSpace(body.Name), strings.TrimSpace(body.Email)
	if name == "" || utf8.RuneCountInString(name) > 100 {
		return nil, errInvalidName
	}
	if body.Role != "lecturer" && body.Role != u.Role { // a Lecturer can do all that a Learner can, so there is no way back
		return nil, errInvalidRequest
	}
	if email != "" && !validEmail(email) || email == "" && u.Username == nil {
		return nil, errInvalidEmail
	}
	old, wasPending := deref(u.Email), deref(u.PendingEmail)
	// Whoever controls the email can reset the password, so a browser left signed in is not enough to change it.
	stillPending := email != "" && strings.EqualFold(email, wasPending)
	if u.Username != nil && u.Onboarded && !strings.EqualFold(email, old) && !stillPending {
		if err := s.checkCurrentPassword(r, u, body.Password); err != nil {
			return nil, err
		}
	}
	u.Name, u.Onboarded, u.PendingEmail = name, true, nil
	switch {
	case email == "":
		u.Email = nil
	case stillPending && !strings.EqualFold(email, old):
		u.PendingEmail = &wasPending // the link already sent is for this spelling
	case !strings.EqualFold(email, old):
		u.PendingEmail = &email
	}
	// The current role and request are read here, because an administrator may have just decided.
	err = s.db.QueryRow(r.Context(), `update public.users set name = $2, email = $4, pending_email = $5, onboarded = true,
		lecturer_request = case when role = 'lecturer' then null when lecturer_request = 'rejected' then 'rejected'
		                        when $3 = 'lecturer' then 'pending' end
		where id = $1::uuid returning role, lecturer_request`, u.ID, u.Name, body.Role, u.Email, u.PendingEmail).
		Scan(&u.Role, &u.LecturerRequest)
	if err != nil {
		return nil, err
	}
	saved := savedProfile{user: u}
	if u.PendingEmail != nil && !stillPending {
		saved.MailSent = s.sendConfirmation(r, u)
	}
	return saved, nil
}

func deref(text *string) string {
	if text == nil {
		return ""
	}
	return *text
}

func (s *server) checkCurrentPassword(r *http.Request, u *user, password string) error {
	var hash string
	err := s.db.QueryRow(r.Context(), `select password_hash from public.users where id = $1::uuid`, u.ID).Scan(&hash)
	if err != nil {
		return err
	}
	ok, err := s.checkAccount(r, *u.Username, hash, password)
	if err == nil && !ok {
		return errWrongCurrentPassword
	}
	return err
}

// changePassword signs out the other browsers.
func (s *server) changePassword(_ http.ResponseWriter, r *http.Request) (any, error) {
	u, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Current, Password string }
	if readBody(r, &body) != nil || u.Username == nil {
		return nil, errInvalidRequest
	}
	if !validPassword(body.Password, *u.Username) {
		return nil, errWeakPassword
	}
	if err := s.checkCurrentPassword(r, u, body.Current); err != nil {
		return nil, err
	}
	hash, ctx := hashPassword(body.Password), r.Context()
	return struct{}{}, pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		return setPassword(ctx, tx, u.ID, hash, sessionHash(r))
	})
}

// setPassword ends every session but one. It also drops all links and the unconfirmed email: whoever knew
// the old password may have typed that address, and could reset the password again once it is confirmed.
func setPassword(ctx context.Context, tx pgx.Tx, userID, hash string, keep []byte) error {
	if _, err := tx.Exec(ctx, `update public.users set password_hash = $2, pending_email = null where id = $1::uuid`, userID, hash); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from public.email_tokens where user_id = $1::uuid`, userID); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `delete from public.sessions where user_id = $1::uuid and token_hash is distinct from $2::bytea`, userID, keep)
	return err
}

///////// Emails about the account /////////

// sendAccountMail sends at once: the job in emails.go can take half an hour.
func (s *server) sendAccountMail(r *http.Request, to, subject, body string) error {
	ctx := r.Context()
	var count int
	err := s.db.QueryRow(ctx, `select count(*) from public.sent_emails where sent_at > now() - interval '1 day'`).Scan(&count)
	if err != nil {
		return err
	}
	if count >= maxEmails+50 { // a full day of invitations must not stop people from getting back in
		return errors.New("the daily email limit is used up")
	}
	if _, err := s.db.Exec(ctx, `insert into public.sent_emails (kind) values ('account')`); err != nil {
		return err
	}
	return s.send(mail.Address{Address: to}, subject, body)
}

func (s *server) limitMail(r *http.Request, to string) error {
	if err := s.try(r.Context(), "mail:"+clientIP(r), 100, 24*time.Hour); err != nil {
		return err
	}
	return s.try(r.Context(), "mail:"+strings.ToLower(to), 3, time.Hour)
}

func (s *server) newEmailToken(ctx context.Context, userID, kind, email string, valid time.Duration) (string, error) {
	token := rand.Text()
	hash := sha256.Sum256([]byte(token))
	_, err := s.db.Exec(ctx, `with old as (delete from public.email_tokens where expires_at <= now())
		insert into public.email_tokens (token_hash, user_id, kind, email, expires_at)
		values ($1, $2::uuid, $3, $4, now() + make_interval(secs => $5))`, hash[:], userID, kind, email, valid.Seconds())
	return token, err
}

// sendConfirmation reports whether the email went out. The profile is saved either way.
func (s *server) sendConfirmation(r *http.Request, u *user) bool {
	err := error(errNoMailServer)
	if s.send != nil {
		err = s.limitMail(r, *u.PendingEmail)
	}
	var token string
	if err == nil {
		token, err = s.newEmailToken(r.Context(), u.ID, "confirm", *u.PendingEmail, 24*time.Hour)
	}
	if err == nil {
		account := "Tài khoản Google"
		if u.Username != nil {
			account = "Tài khoản " + *u.Username
		}
		// The token follows # so that it never reaches a server log.
		err = s.sendAccountMail(r, *u.PendingEmail, "Xác nhận email", fmt.Sprintf(
			"%s trên Queztzone vừa khai địa chỉ email này. Bấm để xác nhận, liên kết dùng được trong 24 giờ:\n\n%s/confirm-email#%s\n\n"+
				"Nếu không phải bạn, hãy bỏ qua thư này.\n", account, s.appURL, token))
	}
	if err != nil {
		log.Printf("confirmation email: %v", err)
	}
	return err == nil
}

func (s *server) resendConfirmation(_ http.ResponseWriter, r *http.Request) (any, error) {
	u, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	if u.PendingEmail == nil {
		return nil, errInvalidRequest
	}
	return map[string]bool{"mailSent": s.sendConfirmation(r, u)}, nil
}

func tokenHash(r *http.Request, body any, token *string) ([]byte, error) {
	if err := readBody(r, body); err != nil {
		return nil, err
	}
	hash := sha256.Sum256([]byte(*token))
	return hash[:], nil
}

func (s *server) confirmEmail(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ Token string }
	hash, err := tokenHash(r, &body, &body.Token)
	if err != nil {
		return nil, err
	}
	tag, err := s.db.Exec(r.Context(), `with used as (
		  delete from public.email_tokens where token_hash = $1 and kind = 'confirm' returning user_id, email, expires_at
		)
		update public.users u set email = u.pending_email, pending_email = null
		from used where u.id = used.user_id and u.pending_email = used.email and used.expires_at > now()`, hash)
	if err == nil && tag.RowsAffected() == 0 {
		err = errLinkExpired
	}
	return struct{}{}, err
}

// resetWait hides whether an account has this email: sending takes a while, finding nothing does not.
var resetWait = 4 * time.Second

func (s *server) forgotPassword(_ http.ResponseWriter, r *http.Request) (any, error) {
	start := time.Now()
	var body struct{ Email string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	email := strings.TrimSpace(body.Email)
	if !validEmail(email) {
		return nil, errInvalidEmail
	}
	if s.send == nil {
		return nil, errNoMailServer
	}
	if err := s.limitMail(r, email); err != nil {
		return nil, err
	}
	if err := s.sendReset(r, email); err != nil {
		log.Printf("password reset email: %v", err)
	}
	time.Sleep(time.Until(start.Add(resetWait)))
	return struct{}{}, nil
}

func (s *server) sendReset(r *http.Request, email string) error {
	type account struct {
		ID       string
		Username *string
		Email    string
	}
	rows, _ := s.db.Query(r.Context(), `select id::text, username, email from public.users
		where lower(email) = lower($1) order by created_at limit 5`, email)
	accounts, err := pgx.CollectRows(rows, pgx.RowToStructByPos[account])
	if err != nil || len(accounts) == 0 {
		return err
	}
	text := "Có người vừa báo quên mật khẩu Queztzone với địa chỉ email này.\n\n"
	for _, a := range accounts {
		if a.Username == nil {
			text += "Bạn có một tài khoản đăng nhập bằng Google, không có mật khẩu: " + s.appURL + "/login\n\n"
			continue
		}
		token, err := s.newEmailToken(r.Context(), a.ID, "reset", a.Email, time.Hour)
		if err != nil {
			return err
		}
		text += fmt.Sprintf("Đặt mật khẩu mới cho tài khoản %s, liên kết dùng được trong 1 giờ:\n%s/reset-password#%s\n\n",
			*a.Username, s.appURL, token)
	}
	// The stored address, not the typed one.
	return s.sendAccountMail(r, accounts[0].Email, "Đặt lại mật khẩu", text+"Nếu không phải bạn, hãy bỏ qua thư này. Mật khẩu vẫn như cũ.\n")
}

func (s *server) resetPassword(w http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ Token, Password string }
	link, err := tokenHash(r, &body, &body.Token)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	const accountSQL = ` from public.email_tokens t join public.users u on u.id = t.user_id
		where t.token_hash = $1 and t.kind = 'reset' and t.expires_at > now() and u.email = t.email and u.username is not null`
	var id, username string
	err = s.db.QueryRow(ctx, `select u.id::text, u.username`+accountSQL, link).Scan(&id, &username)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errLinkExpired
	}
	if err != nil {
		return nil, err
	}
	if !validPassword(body.Password, username) { // the link stays valid for another try
		return nil, errWeakPassword
	}
	hash := hashPassword(body.Password)
	var token string
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `select u.id::text`+accountSQL+` for update`, link).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return errLinkExpired
		}
		if err == nil {
			err = setPassword(ctx, tx, id, hash, nil)
		}
		if err == nil {
			token, err = newSession(ctx, tx, id)
		}
		return err
	})
	if err != nil {
		return nil, err
	}
	s.setSession(w, token)
	return map[string]string{"username": username}, nil
}
