package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	// pgx silently falls back to localhost when the URL is empty.
	url := os.Getenv("DATABASE_URL")
	if url == "" {
		log.Fatal("DATABASE_URL is not set")
	}
	ctx := context.Background()
	db, err := pgxpool.New(ctx, url)
	if err != nil {
		log.Fatal(err)
	}

	if len(os.Args) > 1 {
		switch os.Args[1] {
		case "migrate":
			err = migrate(ctx, db)
		case "seed":
			err = seed(ctx, db)
		case "admin", "remove-admin":
			if len(os.Args) != 3 {
				log.Fatalf("usage: %s <username, or email of a Google account>", os.Args[1])
			}
			err = setAdmin(ctx, db, os.Args[2], os.Args[1] == "admin")
		default:
			log.Fatalf("unknown command %q, want migrate, seed, admin or remove-admin", os.Args[1])
		}
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("%s: done", os.Args[1])
		return
	}

	appURL := env("APP_URL", "http://localhost:3000")
	var google *googleAuth
	if id := os.Getenv("GOOGLE_CLIENT_ID"); id != "" {
		google = newGoogleAuth(googleProvider, id, os.Getenv("GOOGLE_CLIENT_SECRET"), appURL)
	} else {
		log.Print("GOOGLE_CLIENT_ID is not set, sign-in is off")
	}
	ai := newAIClient()
	if ai == nil {
		log.Print("AI_BASE_URL, AI_API_KEY or AI_MODEL is not set, AI is off")
	}
	var send sendFunc
	if host := os.Getenv("SMTP_HOST"); host != "" {
		send = mailer{addr: host + ":465", user: os.Getenv("SMTP_USER"), password: os.Getenv("SMTP_PASSWORD"),
			timeout: emailSendTimeout}.send
	} else if strings.HasPrefix(appURL, "https://") {
		log.Print("SMTP_HOST is not set, the email job is off")
	} else {
		send = logMail
		log.Print("SMTP_HOST is not set, emails are only written to the log")
	}
	handler, err := routes(db, appURL, newImageStore(), google, ai, send, os.Getenv("CRON_SECRET"))
	if err != nil {
		log.Fatal(err)
	}
	srv := &http.Server{
		Addr:              ":" + env("PORT", "8080"),
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       30 * time.Second,
	}
	log.Printf("listening on %s", srv.Addr)
	log.Fatal(srv.ListenAndServe())
}

func env(name, fallback string) string {
	if value := os.Getenv(name); value != "" {
		return value
	}
	return fallback
}
