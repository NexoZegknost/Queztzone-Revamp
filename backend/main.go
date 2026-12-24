package main

import (
	"context"
	"log"
	"net/http"
	"os"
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
		default:
			log.Fatalf("unknown command %q, want migrate or seed", os.Args[1])
		}
		if err != nil {
			log.Fatal(err)
		}
		log.Printf("%s: done", os.Args[1])
		return
	}

	handler, err := routes(db, env("APP_URL", "http://localhost:3000"), env("IMAGES_DIR", "images"))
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
