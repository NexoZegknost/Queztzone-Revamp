package main

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"log"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/jackc/pgx/v5"
	"golang.org/x/oauth2"
)

const sessionDays = 7

type googleAuth struct {
	oauth    oauth2.Config
	verifier *oidc.IDTokenVerifier
}

// googleProvider is written out so the server starts without reaching Google first.
// Source: https://accounts.google.com/.well-known/openid-configuration
var googleProvider = oidc.ProviderConfig{
	IssuerURL:  "https://accounts.google.com",
	AuthURL:    "https://accounts.google.com/o/oauth2/v2/auth",
	TokenURL:   "https://oauth2.googleapis.com/token",
	JWKSURL:    "https://www.googleapis.com/oauth2/v3/certs",
	Algorithms: []string{"RS256"},
}

func newGoogleAuth(config oidc.ProviderConfig, clientID, clientSecret, appURL string) *googleAuth {
	provider := config.NewProvider(context.Background())
	return &googleAuth{
		oauth: oauth2.Config{
			ClientID: clientID, ClientSecret: clientSecret, Endpoint: provider.Endpoint(),
			RedirectURL: strings.TrimSuffix(appURL, "/") + "/auth/google/callback",
			Scopes:      []string{oidc.ScopeOpenID, "email", "profile"},
		},
		verifier: provider.Verifier(&oidc.Config{ClientID: clientID}),
	}
}

///////// Sign in /////////

// safeNext keeps only paths inside this site. Browsers read "/\" as "//" and drop tabs and newlines.
func safeNext(next string) string {
	if !strings.HasPrefix(next, "/") || strings.HasPrefix(next, "//") ||
		strings.Contains(next, `\`) || strings.ContainsFunc(next, unicode.IsControl) {
		return "/"
	}
	return next
}

func (s *server) setCookie(w http.ResponseWriter, name, value, path string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: value, Path: path, MaxAge: maxAge,
		HttpOnly: true, Secure: s.secureCookies, SameSite: http.SameSiteLaxMode,
	})
}

func redirectToLogin(w http.ResponseWriter, r *http.Request, reason, next string) {
	http.Redirect(w, r, "/login?"+url.Values{"error": {reason}, "next": {next}}.Encode(), http.StatusSeeOther)
}

func (s *server) startSignIn(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	next := safeNext(r.URL.Query().Get("next"))
	if s.google == nil {
		redirectToLogin(w, r, "not_configured", next)
		return
	}
	state, nonce, verifier := rand.Text(), rand.Text(), oauth2.GenerateVerifier()
	s.setCookie(w, "sign_in", url.Values{
		"state": {state}, "nonce": {nonce}, "verifier": {verifier}, "next": {next},
	}.Encode(), "/auth/google", 600)
	http.Redirect(w, r, s.google.oauth.AuthCodeURL(state, oidc.Nonce(nonce), oauth2.S256ChallengeOption(verifier),
		oauth2.SetAuthURLParam("prompt", "select_account")), http.StatusSeeOther)
}

func (s *server) finishSignIn(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	var saved url.Values
	if cookie, err := r.Cookie("sign_in"); err == nil {
		saved, _ = url.ParseQuery(cookie.Value)
	}
	s.setCookie(w, "sign_in", "", "/auth/google", -1)
	next, query := safeNext(saved.Get("next")), r.URL.Query()
	state := saved.Get("state")
	switch {
	case s.google == nil:
		redirectToLogin(w, r, "not_configured", next)
		return
	case state == "" || subtle.ConstantTimeCompare([]byte(state), []byte(query.Get("state"))) == 0:
		redirectToLogin(w, r, "failed", next)
		return
	case query.Get("error") == "access_denied":
		redirectToLogin(w, r, "cancelled", next)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	account, err := s.google.exchange(ctx, query.Get("code"), saved.Get("verifier"), saved.Get("nonce"))
	var token string
	var created bool
	if err == nil {
		token, created, err = s.createSession(ctx, account)
	}
	if err != nil {
		log.Printf("google sign-in: %v", err)
		redirectToLogin(w, r, "failed", next)
		return
	}
	s.setCookie(w, "session", token, "/", sessionDays*24*3600)
	if created {
		next = "/welcome?" + url.Values{"next": {next}}.Encode()
	}
	http.Redirect(w, r, next, http.StatusSeeOther)
}

type googleAccount struct {
	Sub           string `json:"sub"`
	Email         string `json:"email"`
	EmailVerified bool   `json:"email_verified"`
	Name          string `json:"name"`
	Nonce         string `json:"nonce"`
}

func (g *googleAuth) exchange(ctx context.Context, code, verifier, nonce string) (account googleAccount, err error) {
	token, err := g.oauth.Exchange(ctx, code, oauth2.VerifierOption(verifier))
	if err != nil {
		return account, err
	}
	raw, _ := token.Extra("id_token").(string)
	idToken, err := g.verifier.Verify(ctx, raw)
	if err != nil {
		return account, err
	}
	if err := idToken.Claims(&account); err != nil {
		return account, err
	}
	if nonce == "" || account.Nonce != nonce {
		return account, errors.New("nonce does not match")
	}
	if account.Email == "" || !account.EmailVerified { // the site sends mail to this address
		return account, errors.New("no verified email")
	}
	if strings.TrimSpace(account.Name) == "" {
		account.Name = account.Email
	}
	return account, nil
}

// createSession finds the account by its Google id, because the email can change.
func (s *server) createSession(ctx context.Context, account googleAccount) (token string, created bool, err error) {
	token = rand.Text()
	hash := sha256.Sum256([]byte(token))
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var userID string
		// xmax is 0 only on a row that was just inserted.
		err := tx.QueryRow(ctx, `
			insert into public.users (google_sub, email, name) values ($1, $2, $3)
			on conflict (google_sub) do update set email = excluded.email, name = excluded.name
			returning id::text, xmax = 0`, account.Sub, account.Email, account.Name).Scan(&userID, &created)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `delete from public.sessions where expires_at <= now()`); err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `insert into public.sessions (token_hash, user_id, expires_at)
			values ($1, $2::uuid, now() + make_interval(days => $3))`, hash[:], userID, sessionDays)
		return err
	})
	return token, created, err
}

func (s *server) signOut(w http.ResponseWriter, r *http.Request) (any, error) {
	if _, err := s.db.Exec(r.Context(), `delete from public.sessions where token_hash = $1`, sessionHash(r)); err != nil {
		return nil, err
	}
	s.setCookie(w, "session", "", "/", -1)
	return struct{}{}, nil
}

///////// Who is asking /////////

type user struct {
	ID    string `json:"-"`
	Name  string `json:"name"`
	Email string `json:"email"`
	Role  string `json:"role"`

	EmailNotifications bool `json:"emailNotifications"`
}

// sessionHash is nil when the browser sent no session cookie.
func sessionHash(r *http.Request) []byte {
	cookie, err := r.Cookie("session")
	if err != nil {
		return nil
	}
	hash := sha256.Sum256([]byte(cookie.Value))
	return hash[:]
}

// currentUser returns errNotSignedIn for a guest.
func (s *server) currentUser(r *http.Request) (*user, error) {
	hash := sessionHash(r)
	if hash == nil {
		return nil, errNotSignedIn
	}
	var u user
	err := s.db.QueryRow(r.Context(), `select u.id::text, u.name, u.email, u.role, u.email_notifications
		from public.sessions s join public.users u on u.id = s.user_id
		where s.token_hash = $1 and s.expires_at > now()`, hash).
		Scan(&u.ID, &u.Name, &u.Email, &u.Role, &u.EmailNotifications)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errNotSignedIn
	}
	if err != nil {
		return nil, err
	}
	return &u, nil
}

// lecturer returns the signed-in user, or an error if that is not a Lecturer.
// Handlers must still filter by the owner of the data.
func (s *server) lecturer(r *http.Request) (*user, error) {
	u, err := s.currentUser(r)
	if err == nil && u.Role != "lecturer" {
		return nil, errLecturerOnly
	}
	return u, err
}

func (s *server) getMe(_ http.ResponseWriter, r *http.Request) (any, error) {
	return s.currentUser(r)
}

// becomeLecturer is open to everyone for now, see docs/auth-design.md.
func (s *server) becomeLecturer(_ http.ResponseWriter, r *http.Request) (any, error) {
	u, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	u.Role = "lecturer"
	_, err = s.db.Exec(r.Context(), `update public.users set role = $2 where id = $1::uuid`, u.ID, u.Role)
	return u, err
}

// setNotifications starts a new summary period, so that turning emails on again does not report the time in between.
func (s *server) setNotifications(_ http.ResponseWriter, r *http.Request) (any, error) {
	u, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Enabled *bool }
	if readBody(r, &body) != nil || body.Enabled == nil {
		return nil, errInvalidRequest
	}
	u.EmailNotifications = *body.Enabled
	_, err = s.db.Exec(r.Context(), `update public.users set email_notifications = $2,
		digest_sent_at = case when email_notifications then digest_sent_at else now() end
		where id = $1::uuid`, u.ID, u.EmailNotifications)
	return u, err
}
