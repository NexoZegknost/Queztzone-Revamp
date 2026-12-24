package main

import (
	"context"
	"embed"
	"fmt"
	"io/fs"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations/*.sql
var migrations embed.FS

//go:embed seed.sql
var seedSQL string

// migrate applies the files in migrations/ that have not run yet, in name order.
func migrate(ctx context.Context, db *pgxpool.Pool) error {
	files, err := fs.Glob(migrations, "migrations/*.sql")
	if err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		err := execScript(ctx, tx, `
			select pg_advisory_xact_lock(726310);
			create table if not exists public.schema_migrations (name text primary key);
			alter table public.schema_migrations enable row level security;`)
		if err != nil {
			return err
		}
		for _, file := range files {
			tag, err := tx.Exec(ctx, `insert into public.schema_migrations values ($1) on conflict do nothing`, file)
			if err != nil {
				return err
			}
			if tag.RowsAffected() == 0 {
				continue
			}
			sql, err := migrations.ReadFile(file)
			if err != nil {
				return err
			}
			if err := execScript(ctx, tx, string(sql)); err != nil {
				return fmt.Errorf("%s: %w", file, err)
			}
		}
		return nil
	})
}

// seed adds the sample tests.
func seed(ctx context.Context, db *pgxpool.Pool) error {
	return pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error { return execScript(ctx, tx, seedSQL) })
}

// execScript runs several statements at once, which tx.Exec does not allow.
func execScript(ctx context.Context, tx pgx.Tx, sql string) error {
	_, err := tx.Conn().PgConn().Exec(ctx, sql).ReadAll()
	return err
}
