package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// The rules are in docs/admin.md.

var (
	errAdminOnly   = &apiError{403, "admin_only", "Chỉ quản trị viên dùng được phần này."}
	errExamHidden  = &apiError{409, "exam_hidden", "Quản trị viên đã ẩn bài này nên chưa công bố được. Bạn vẫn lưu riêng tư được."}
	errUserChanged = &apiError{409, "user_changed", "Tài khoản này vừa thay đổi. Hãy tải lại trang."}
)

// setAdmin runs from the command line only. An administrator is also a Lecturer.
func setAdmin(ctx context.Context, db *pgxpool.Pool, account string, on bool) error {
	return pgx.BeginFunc(ctx, db, func(tx pgx.Tx) error {
		// A username has no @. Emails here are confirmed, and one address can belong to several accounts.
		tag, err := tx.Exec(ctx, `update public.users set is_admin = $2,
			role = case when $2 then 'lecturer' else role end,
			lecturer_request = case when $2 then null else lecturer_request end
			where username = lower($1) or username is null and lower(email) = lower($1)`, strings.TrimSpace(account), on)
		if err != nil {
			return err
		}
		if n := tag.RowsAffected(); n != 1 {
			return fmt.Errorf("%d accounts match %q, want 1: register first, then give the username, or the email of a Google account", n, account)
		}
		return nil
	})
}

func (s *server) admin(r *http.Request) (*user, error) {
	u, err := s.currentUser(r)
	if err == nil && !u.Admin {
		return nil, errAdminOnly
	}
	return u, err
}

// readList checks the query of both lists below. shown must be one of the filters.
func (s *server) readList(r *http.Request, filters ...string) (shown, search string, offset int, err error) {
	if _, err = s.admin(r); err != nil {
		return
	}
	shown, search = r.URL.Query().Get("show"), strings.TrimSpace(r.URL.Query().Get("q"))
	offset, err = readOffset(r)
	if !strings.Contains(" "+strings.Join(filters, " ")+" ", " "+shown+" ") ||
		!utf8.ValidString(search) || strings.ContainsRune(search, 0) {
		err = errInvalidRequest
	}
	return
}

///////// Lecturers /////////

type listedUser struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Username     *string   `json:"username"`
	Email        *string   `json:"email"`
	PendingEmail *string   `json:"pendingEmail"`
	CreatedAt    time.Time `json:"createdAt"`
	Admin        bool      `json:"admin"`
	ExamCount    int       `json:"examCount"`
}

func (s *server) listUsers(_ http.ResponseWriter, r *http.Request) (any, error) {
	shown, search, offset, err := s.readList(r, "pending", "lecturer", "rejected")
	if err != nil {
		return nil, err
	}
	total := 0
	rows, _ := s.db.Query(r.Context(), `
		select u.id::text, u.name, u.username, u.email, u.pending_email, u.created_at, u.is_admin,
		       (select count(*) from public.exams where owner_id = u.id), count(*) over ()
		from public.users u
		where case $1 when 'lecturer' then u.role = 'lecturer' else u.lecturer_request = $1 end
		  and strpos(lower(concat_ws(' ', u.name, u.username, u.email, u.pending_email)), lower($2)) > 0
		order by u.created_at desc, u.id limit $3::int offset $4::bigint`, shown, search, pageSize, offset)
	users, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (u listedUser, err error) {
		err = row.Scan(&u.ID, &u.Name, &u.Username, &u.Email, &u.PendingEmail, &u.CreatedAt, &u.Admin, &u.ExamCount, &total)
		return u, err
	})
	return map[string]any{"users": users, "total": total}, err
}

// setLecturer approves a request, or refuses it. Refusing somebody who already is a Lecturer closes their tests.
func (s *server) setLecturer(_ http.ResponseWriter, r *http.Request) (any, error) {
	if _, err := s.admin(r); err != nil {
		return nil, err
	}
	var body struct{ Approved *bool }
	id, ctx := r.PathValue("user"), r.Context()
	if readBody(r, &body) != nil || body.Approved == nil || !uuidPattern.MatchString(id) {
		return nil, errInvalidRequest
	}
	return struct{}{}, pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		change := `role = 'learner', lecturer_request = 'rejected'
			where id = $1::uuid and not is_admin and (role = 'lecturer' or lecturer_request = 'pending')`
		if *body.Approved {
			change = `role = 'lecturer', lecturer_request = null where id = $1::uuid and lecturer_request is not null`
		}
		tag, err := tx.Exec(ctx, `update public.users set `+change, id)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return errUserChanged
		}
		if !*body.Approved {
			_, err = tx.Exec(ctx, `update public.exams set access = 'private' where owner_id = $1::uuid and access <> 'private'`, id)
		}
		return err
	})
}

///////// Tests /////////

type reviewedExam struct {
	ID           string    `json:"id"`
	Title        string    `json:"title"`
	Code         string    `json:"code"`
	Mode         string    `json:"mode"`
	Access       string    `json:"access"`
	HiddenReason *string   `json:"hiddenReason"`
	Owner        string    `json:"owner"`
	OwnerAccount string    `json:"ownerAccount"` // the username, or the email of a Google account
	CreatedAt    time.Time `json:"createdAt"`
	AttemptCount int       `json:"attemptCount"`
}

// Tests that their Lecturer keeps private are nobody else's business, unless they were hidden.
const reviewedSQL = `
	select e.id::text, e.title, e.code, e.mode, e.access, e.hidden_reason, u.name, coalesce(u.username, u.email, ''), e.created_at,
	       (select count(*) from public.attempts where exam_id = e.id), count(*) over ()
	from public.exams e join public.users u on u.id = e.owner_id
	where (e.access <> 'private' or e.hidden_reason is not null) and `

func (e *reviewedExam) fields(total *int) []any {
	return []any{&e.ID, &e.Title, &e.Code, &e.Mode, &e.Access, &e.HiddenReason, &e.Owner, &e.OwnerAccount, &e.CreatedAt,
		&e.AttemptCount, total}
}

func (s *server) listReviewedExams(_ http.ResponseWriter, r *http.Request) (any, error) {
	shown, search, offset, err := s.readList(r, "public", "restricted", "hidden")
	if err != nil {
		return nil, err
	}
	total := 0
	rows, _ := s.db.Query(r.Context(), reviewedSQL+`
		case $1 when 'hidden' then e.hidden_reason is not null else e.access = $1 end
		and strpos(lower(concat_ws(' ', e.title, e.code, u.name, u.username, u.email)), lower($2)) > 0
		order by e.created_at desc, e.id limit $3::int offset $4::bigint`, shown, search, pageSize, offset)
	exams, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (e reviewedExam, err error) {
		err = row.Scan(e.fields(&total)...)
		return e, err
	})
	return map[string]any{"exams": exams, "total": total}, err
}

type reviewedQuestion struct {
	Number      int64           `json:"number"`
	GroupPrompt *string         `json:"groupPrompt"` // the part shared with other questions
	Prompt      string          `json:"prompt"`
	Texts       json.RawMessage `json:"texts"` // choices or statements
	Explanation string          `json:"explanation"`
}

// reviewExam shows everything that learners of the test can read.
func (s *server) reviewExam(_ http.ResponseWriter, r *http.Request) (any, error) {
	if _, err := s.admin(r); err != nil {
		return nil, err
	}
	id, ctx, total := r.PathValue("exam"), r.Context(), 0
	if !uuidPattern.MatchString(id) {
		return nil, errExamNotFound
	}
	var e struct {
		reviewedExam
		Description string             `json:"description"`
		Rules       string             `json:"rules"`
		Questions   []reviewedQuestion `json:"questions"`
	}
	err := s.db.QueryRow(ctx, reviewedSQL+`e.id = $1::uuid`, id).Scan(e.fields(&total)...)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errExamNotFound
	}
	if err != nil {
		return nil, err
	}
	var ownerID, packageID string
	err = s.db.QueryRow(ctx, `select owner_id::text, package_id::text, description, rules from public.exams where id = $1::uuid`, id).
		Scan(&ownerID, &packageID, &e.Description, &e.Rules)
	if err != nil {
		return nil, err
	}
	p, err := findPackage(ctx, s.db, ownerID, packageID)
	if err != nil {
		return nil, err
	}
	points, err := packagePoints(ctx, s.db, p)
	if err != nil {
		return nil, err
	}
	numbers := []int64{}
	for number := range points {
		numbers = append(numbers, number)
	}
	rows, _ := s.db.Query(ctx, `
		select q.number, g.prompt, q.prompt, jsonb_path_query_array(q.content, 'strict $.**.text'), coalesce(k.explanation, '')
		from public.questions q
		left join public.question_groups g on g.id = q.group_id
		left join public.question_keys k on k.question_id = q.id
		where q.number = any($1::bigint[]) and q.status = 'active' order by q.number`, numbers)
	e.Questions, err = pgx.CollectRows(rows, pgx.RowToStructByPos[reviewedQuestion])
	return e, err
}

// hideExam makes the test private and keeps it so. A null reason lets the Lecturer publish it again.
func (s *server) hideExam(_ http.ResponseWriter, r *http.Request) (any, error) {
	if _, err := s.admin(r); err != nil {
		return nil, err
	}
	var body struct{ HiddenReason *string }
	id := r.PathValue("exam")
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if body.HiddenReason != nil {
		*body.HiddenReason = strings.TrimSpace(*body.HiddenReason)
		if n := utf8.RuneCountInString(*body.HiddenReason); n == 0 || n > 500 || strings.ContainsRune(*body.HiddenReason, 0) {
			return nil, errInvalidRequest
		}
	}
	if !uuidPattern.MatchString(id) {
		return nil, errExamNotFound
	}
	tag, err := s.db.Exec(r.Context(), `update public.exams set hidden_reason = $2, access = 'private'
		where id = $1::uuid and (hidden_reason is not null or $2::text is not null and access <> 'private')`, id, body.HiddenReason)
	if err == nil && tag.RowsAffected() == 0 {
		err = errExamNotFound
	}
	return struct{}{}, err
}
