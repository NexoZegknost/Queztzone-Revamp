package main

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

var (
	errExamNotFound    = &apiError{404, "exam_not_found", "Không tìm thấy bài kiểm tra này."}
	errAttemptNotFound = &apiError{404, "attempt_not_found", "Không tìm thấy lượt làm này."}
	errNotDrawable     = &apiError{409, "not_drawable", "Gói câu hỏi chưa đủ câu nên chưa mở bài được. Hãy lưu riêng tư."}
	errModeFixed       = &apiError{409, "mode_fixed", "Bài đã có người làm nên không đổi được chế độ."}
	errAttemptRunning  = &apiError{409, "attempt_running", "Người này đang làm bài nên chưa xóa được."}
)

///////// Settings /////////

// examSettings lists its columns in the same order as getOwnExam and saveExam.
type examSettings struct {
	Title            string     `json:"title"`
	PackageID        string     `json:"packageId"`
	Description      string     `json:"description"`
	Rules            string     `json:"rules"`
	InfoFields       []string   `json:"infoFields"`
	Access           string     `json:"access"`
	ShuffleQuestions bool       `json:"shuffleQuestions"`
	ShuffleOptions   bool       `json:"shuffleOptions"`
	OpensAt          *time.Time `json:"opensAt"`
	ClosesAt         *time.Time `json:"closesAt"`
	TimeLimitMinutes *int       `json:"timeLimitMinutes"`
	MaxAttempts      *int       `json:"maxAttempts"`
	AllowGuests      bool       `json:"allowGuests"`
	Safekey          *string    `json:"safekey"`
	RequireJoinkey   bool       `json:"requireJoinkey"`
	ShowScore        string     `json:"showScore"`
	ShowAnswers      string     `json:"showAnswers"`
	Display          string     `json:"display"`
	QuestionsPerPage *int       `json:"questionsPerPage"`
	Scoring          string     `json:"scoring"`
	MultiplyByLevel  bool       `json:"multiplyByLevel"`
	TrueFalseScale   string     `json:"trueFalseScale"`
	TotalPoints      *float64   `json:"totalPoints"`
	PenalizeWrong    bool       `json:"penalizeWrong"`
	PenaltyRate      *float64   `json:"penaltyRate"`
	Mode             string     `json:"mode"`
	QuestionSeconds  *int       `json:"questionSeconds"`
	EmailScores      *bool      `json:"emailScores"` // null: unchanged, on for a new test
	Live             bool       `json:"live"`        // arena only
}

type examPoints struct {
	Number int64   `json:"number"`
	Points float64 `json:"points"`
}

type examInput struct {
	examSettings
	Points  []examPoints `json:"points"` // questions whose points differ from the package, for free scoring
	NewCode bool         `json:"newCode"`
}

// readExam leaves the ranges and the rules between settings to the constraints of public.exams, see badReference.
func readExam(r *http.Request) (body examInput, err error) {
	if err := readBody(r, &body); err != nil {
		return body, err
	}
	if body.Title, err = cleanTitle(body.Title); err != nil {
		return body, err
	}
	if !uuidPattern.MatchString(body.PackageID) {
		return body, errPackageNotFound
	}
	if codePrefixes[body.Mode] == "" || body.InfoFields == nil || len(body.InfoFields) > 6 || len(body.Description) > 50_000 || len(body.Rules) > 50_000 {
		return body, errInvalidRequest
	}
	if body.Safekey != nil {
		*body.Safekey = strings.TrimSpace(*body.Safekey) // startAttempt trims what the learner types
		if utf8.RuneCountInString(*body.Safekey) > 100 {
			return body, errInvalidRequest
		}
	}
	return body, nil
}

var codePrefixes = map[string]string{"exam": "EX-", "practice": "PR-", "arena": "CT-"}

func newExamCode(mode string) string { return codePrefixes[mode] + newCode() + newCode()[:4] }

// saveExam stores the settings over an exam that ownerID owns.
func saveExam(ctx context.Context, tx pgx.Tx, ownerID, examID string, body examInput) error {
	var access, packageID, mode, code string
	var attempted, hidden, live bool
	err := tx.QueryRow(ctx, `select access, package_id::text, mode, code, live,
		exists (select 1 from public.attempts where exam_id = $1::uuid)
		  or exists (select 1 from public.live_rooms where exam_id = $1::uuid and ended_at is null), hidden_reason is not null
		from public.exams where id = $1::uuid`, examID).Scan(&access, &packageID, &mode, &code, &live, &attempted, &hidden)
	if err != nil {
		return err
	}
	if hidden && body.Access != "private" {
		return errExamHidden
	}
	if (body.Mode != mode || body.Live != live) && attempted {
		return errModeFixed
	}
	if body.Mode != mode || body.NewCode {
		code = newExamCode(body.Mode)
	}
	p, err := findPackage(ctx, tx, ownerID, body.PackageID)
	if err != nil {
		return err
	}
	if body.Mode == "arena" && slices.Contains(p.Types, "essay") {
		return errEssayInArena
	}
	// An open test keeps its other settings editable when the bank runs short later.
	if body.Access != "private" && p.Problem != "" && (access == "private" || packageID != body.PackageID) {
		return errNotDrawable
	}
	_, err = tx.Exec(ctx, `
		update public.exams set title = $2, package_id = $3::uuid, description = $4, rules = $5, info_fields = $6::text[],
		  access = $7, shuffle_questions = $8, shuffle_options = $9, opens_at = $10::timestamptz,
		  closes_at = $11::timestamptz, time_limit_minutes = $12::int, max_attempts = $13::int, allow_guests = $14,
		  safekey = $15, require_joinkey = $16, show_score = $17, show_answers = $18, display = $19,
		  questions_per_page = $20::int, scoring = $21, multiply_by_level = $22, true_false_scale = $23,
		  total_points = $24::float8::numeric, penalize_wrong = $25, penalty_rate = $26::float8::numeric,
		  mode = $27, question_seconds = $28::int, code = $29, email_scores = coalesce($30::boolean, email_scores), live = $31
		where id = $1::uuid`, examID,
		body.Title, body.PackageID, body.Description, body.Rules, body.InfoFields,
		body.Access, body.ShuffleQuestions, body.ShuffleOptions, body.OpensAt,
		body.ClosesAt, body.TimeLimitMinutes, body.MaxAttempts, body.AllowGuests,
		body.Safekey, body.RequireJoinkey, body.ShowScore, body.ShowAnswers, body.Display,
		body.QuestionsPerPage, body.Scoring, body.MultiplyByLevel, body.TrueFalseScale,
		body.TotalPoints, body.PenalizeWrong, body.PenaltyRate,
		body.Mode, body.QuestionSeconds, code, body.EmailScores, body.Live)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from public.exam_points where exam_id = $1::uuid`, examID); err != nil {
		return err
	}
	if body.Scoring != "free" || len(body.Points) == 0 {
		return nil
	}
	pointsJSON, err := json.Marshal(body.Points)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `insert into public.exam_points (exam_id, question_number, points)
		select $1::uuid, number, points from jsonb_to_recordset($2::jsonb) as p (number bigint, points numeric)
		where exists (select 1 from public.questions q where q.number = p.number and q.bank_id = $3::uuid)
		on conflict do nothing`, examID, string(pointsJSON), p.BankID)
	return err
}

func (s *server) createExam(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	body, err := readExam(r)
	if err != nil {
		return nil, err
	}
	body.NewCode = false
	var id string
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `insert into public.exams (owner_id, package_id, title, code)
			values ($1::uuid, $2::uuid, $3, $4) returning id::text`,
			owner.ID, body.PackageID, body.Title, newExamCode("exam")).Scan(&id)
		if err != nil {
			return err
		}
		return saveExam(ctx, tx, owner.ID, id, body)
	})
	return map[string]string{"id": id}, badReference(err)
}

// lockExam returns the id in the path, or errExamNotFound if the Lecturer does not own the exam.
func lockExam(r *http.Request, tx pgx.Tx, ownerID string) (string, error) {
	id := r.PathValue("exam")
	if !uuidPattern.MatchString(id) {
		return "", errExamNotFound
	}
	err := tx.QueryRow(r.Context(), `select id::text from public.exams
		where id = $1::uuid and owner_id = $2::uuid for no key update`, id, ownerID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errExamNotFound
	}
	return id, err
}

func (s *server) updateExam(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	body, err := readExam(r)
	if err != nil {
		return nil, err
	}
	err = pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		id, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		return saveExam(r.Context(), tx, owner.ID, id, body)
	})
	return struct{}{}, badReference(err)
}

func (s *server) deleteExam(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	err = s.begin(r.Context(), func(tx pgx.Tx) error {
		id, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		_, err = tx.Exec(r.Context(), `delete from public.exams where id = $1::uuid`, id)
		return err
	})
	return struct{}{}, err
}

func (s *server) listOwnExams(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	type listedExam struct {
		examSummary
		ID           string `json:"id"`
		Access       string `json:"access"`
		State        string `json:"state"`
		MaxAttempts  *int   `json:"maxAttempts"`
		AttemptCount int    `json:"attemptCount"`
		NewFeedback  int    `json:"newFeedback"`
		Ungraded     int    `json:"ungraded"` // attempts with an essay to score
		Hidden       bool   `json:"hidden"`
	}
	ctx := r.Context()
	rows, _ := s.db.Query(ctx, examSQL+`e.owner_id = $1::uuid order by e.created_at desc, e.id`, owner.ID)
	exams, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (listedExam, error) {
		e, err := scanExam(row)
		return listedExam{examSummary: e.examSummary, ID: e.id, Access: e.access, State: e.State, MaxAttempts: e.MaxAttempts, Hidden: e.hiddenReason != nil}, err
	})
	if err != nil {
		return nil, err
	}
	rows, _ = s.db.Query(ctx, `
		select a.exam_id::text, count(*), coalesce(sum((
		  select count(*) from public.feedback where attempt_id = a.id and read_at is null)), 0),
		  count(*) filter (where a.submitted_at is not null and a.score is null)
		from public.attempts a
		join public.exams e on e.id = a.exam_id where e.owner_id = $1::uuid group by a.exam_id`, owner.ID)
	var id string
	var count, unread, ungraded int
	counts := map[string][3]int{}
	if _, err := pgx.ForEachRow(rows, []any{&id, &count, &unread, &ungraded}, func() error {
		counts[id] = [3]int{count, unread, ungraded}
		return nil
	}); err != nil {
		return nil, err
	}
	for i := range exams {
		n := counts[exams[i].ID]
		exams[i].AttemptCount, exams[i].NewFeedback, exams[i].Ungraded = n[0], n[1], n[2]
	}
	return map[string]any{"exams": exams}, nil
}

func (s *server) getOwnExam(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var e struct {
		examSettings
		Points       []examPoints `json:"points"`
		Code         string       `json:"code"`
		AttemptCount int          `json:"attemptCount"`
		HiddenReason *string      `json:"hiddenReason"`
	}
	id := r.PathValue("exam")
	if !uuidPattern.MatchString(id) {
		return nil, errExamNotFound
	}
	err = s.db.QueryRow(r.Context(), `
		select title, package_id::text, description, rules, info_fields, access, shuffle_questions, shuffle_options,
		       opens_at, closes_at, time_limit_minutes, max_attempts, allow_guests, safekey, require_joinkey,
		       show_score, show_answers, display, questions_per_page, scoring, multiply_by_level, true_false_scale,
		       total_points::float8, penalize_wrong, penalty_rate::float8, mode, question_seconds, email_scores, live,
		       (select coalesce(jsonb_agg(jsonb_build_object('number', question_number, 'points', points)), '[]')
		        from public.exam_points where exam_id = e.id),
		       code, (select count(*) from public.attempts where exam_id = e.id), hidden_reason
		from public.exams e where id = $1::uuid and owner_id = $2::uuid`, id, owner.ID).Scan(
		&e.Title, &e.PackageID, &e.Description, &e.Rules, &e.InfoFields, &e.Access, &e.ShuffleQuestions, &e.ShuffleOptions,
		&e.OpensAt, &e.ClosesAt, &e.TimeLimitMinutes, &e.MaxAttempts, &e.AllowGuests, &e.Safekey, &e.RequireJoinkey,
		&e.ShowScore, &e.ShowAnswers, &e.Display, &e.QuestionsPerPage, &e.Scoring, &e.MultiplyByLevel, &e.TrueFalseScale,
		&e.TotalPoints, &e.PenalizeWrong, &e.PenaltyRate, &e.Mode, &e.QuestionSeconds, &e.EmailScores, &e.Live, &e.Points, &e.Code, &e.AttemptCount,
		&e.HiddenReason)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errExamNotFound
	}
	return e, err
}

///////// Attempts /////////

type listedAttempt struct {
	ID              string     `json:"id"`
	LearnerName     string     `json:"learnerName"`
	Email           *string    `json:"email"` // the username if there is no email, null for a guest
	Retry           bool       `json:"retry"` // practice on the wrong answers of an earlier attempt
	StartedAt       time.Time  `json:"startedAt"`
	SubmittedAt     *time.Time `json:"submittedAt"`
	DurationSeconds *int       `json:"durationSeconds"`
	Score           *float64   `json:"score"` // null: not submitted, or an essay waits to be scored
	MaxScore        float64    `json:"maxScore"`
	Answered        int        `json:"answered"`
	QuestionCount   int        `json:"questionCount"`
	SecondsLeft     *int       `json:"secondsLeft"` // null: no time limit, or submitted
	ExtraMinutes    int        `json:"extraMinutes"`
	DeviceConflicts int        `json:"deviceConflicts"` // from 2 on, the attempt was submitted because of it
	ResumeCode      *string    `json:"resumeCode"`      // null once submitted
}

// submitExpired submits the attempts whose learners left before their time ran out.
// shortcut: one transaction each, 200 per call, the email job continues 15 minutes later.
// where picks the attempts and may use public.attempts as a.
func (s *server) submitExpired(ctx context.Context, where string, args ...any) error {
	rows, _ := s.db.Query(ctx, `select a.id::text from public.attempts a join public.exams e on e.id = a.exam_id
		where `+where+` and a.submitted_at is null and `+expiredSQL+` limit 200`, args...)
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	for _, id := range ids {
		err := pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
			a, err := loadAttempt(ctx, tx, id)
			if err != nil || a.submittedAt != nil || !a.expired {
				return err
			}
			return finish(ctx, tx, a)
		})
		if err != nil && !errors.Is(err, errNoAttempt) {
			log.Printf("submit expired attempt %s: %v", id, err) // the others still have to be shown
		}
	}
	return ctx.Err()
}

func readOffset(r *http.Request) (int, error) {
	text := r.URL.Query().Get("offset")
	if text == "" {
		return 0, nil
	}
	offset, err := strconv.Atoi(text)
	if err != nil || offset < 0 {
		return 0, errInvalidRequest
	}
	return offset, nil
}

// ownExam returns the id in the path, or errExamNotFound if the Lecturer does not own the exam.
func (s *server) ownExam(r *http.Request) (id string, err error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return "", err
	}
	if id = r.PathValue("exam"); !uuidPattern.MatchString(id) {
		return "", errExamNotFound
	}
	err = s.db.QueryRow(r.Context(), `select id::text from public.exams where id = $1::uuid and owner_id = $2::uuid`,
		id, owner.ID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errExamNotFound
	}
	return id, err
}

func (s *server) listAttempts(_ http.ResponseWriter, r *http.Request) (any, error) {
	id, err := s.ownExam(r)
	if err != nil {
		return nil, err
	}
	ctx, search := r.Context(), strings.TrimSpace(r.URL.Query().Get("q"))
	offset, err := readOffset(r)
	if err != nil {
		return nil, err
	}
	if !utf8.ValidString(search) || strings.ContainsRune(search, 0) {
		return nil, errInvalidRequest
	}
	if err := s.submitExpired(ctx, "a.exam_id = $1::uuid", id); err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(ctx, `
		select a.id::text, a.learner_name, coalesce(u.email, u.username), a.retry_of is not null, a.started_at, a.submitted_at, a.duration_seconds,
		       a.score::float8, a.max_score::float8,
		       (select count(answer) from public.attempt_questions where attempt_id = a.id),
		       (select count(*) from public.attempt_questions where attempt_id = a.id),
		       case when a.submitted_at is null then `+secondsLeftSQL+` end,
		       a.extra_minutes, a.device_conflicts, case when a.submitted_at is null then a.resume_code end,
		       count(*) over ()
		from public.attempts a
		join public.exams e on e.id = a.exam_id
		left join public.users u on u.id = a.learner_id
		where a.exam_id = $1::uuid
		  and ($2 = '' or strpos(lower(a.learner_name), lower($2)) > 0 or strpos(lower(coalesce(u.email, u.username)), lower($2)) > 0)
		order by a.started_at desc, a.id limit $3::int offset $4::bigint`, id, search, pageSize, offset)
	total := 0
	attempts, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (a listedAttempt, err error) {
		err = row.Scan(&a.ID, &a.LearnerName, &a.Email, &a.Retry, &a.StartedAt, &a.SubmittedAt, &a.DurationSeconds,
			&a.Score, &a.MaxScore, &a.Answered, &a.QuestionCount, &a.SecondsLeft,
			&a.ExtraMinutes, &a.DeviceConflicts, &a.ResumeCode, &total)
		return a, err
	})
	return map[string]any{"attempts": attempts, "total": total}, err
}

// withOwnAttempt locks an attempt at an exam of this Lecturer.
func (s *server) withOwnAttempt(r *http.Request, handle func(pgx.Tx, *attempt) error) error {
	owner, err := s.lecturer(r)
	if err != nil {
		return err
	}
	ctx, id := r.Context(), r.PathValue("attempt")
	if !uuidPattern.MatchString(id) {
		return errAttemptNotFound
	}
	return s.begin(ctx, func(tx pgx.Tx) error {
		var owned bool
		err := tx.QueryRow(ctx, `select exists (select 1 from public.attempts a join public.exams e on e.id = a.exam_id
			where a.id = $1::uuid and e.owner_id = $2::uuid)`, id, owner.ID).Scan(&owned)
		if err != nil {
			return err
		}
		if !owned {
			return errAttemptNotFound
		}
		a, err := loadAttempt(ctx, tx, id)
		if err != nil {
			return err
		}
		return handle(tx, a)
	})
}

// addExtraTime also revives an attempt that ran out of time but was not submitted yet.
func (s *server) addExtraTime(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ Minutes int }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if body.Minutes < 1 || body.Minutes > 1440 {
		return nil, errInvalidRequest
	}
	err := s.withOwnAttempt(r, func(tx pgx.Tx, a *attempt) error {
		if a.submittedAt != nil {
			return errSubmitted
		}
		_, err := tx.Exec(r.Context(), `update public.attempts set extra_minutes = extra_minutes + $2::int
			where id = $1::uuid`, a.id, body.Minutes)
		return err
	})
	return struct{}{}, badReference(err)
}

func (s *server) deleteAttempt(_ http.ResponseWriter, r *http.Request) (any, error) {
	err := s.withOwnAttempt(r, func(tx pgx.Tx, a *attempt) error {
		if a.submittedAt == nil {
			return errAttemptRunning
		}
		_, err := tx.Exec(r.Context(), `delete from public.attempts where id = $1::uuid`, a.id)
		return err
	})
	return struct{}{}, err
}

///////// Joinkeys /////////

type joinkey struct {
	Code   string     `json:"code"`
	UsedAt *time.Time `json:"usedAt"`
	UsedBy *string    `json:"usedBy"` // null if unused, or if the attempt was deleted
	SentTo *string    `json:"sentTo"` // the invited person who has it
}

func (s *server) listJoinkeys(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var joinkeys []joinkey
	err = pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		id, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		rows, _ := tx.Query(r.Context(), `select j.code, j.used_at, a.learner_name, i.email
			from public.joinkeys j left join public.attempts a on a.id = j.attempt_id
			left join public.invitations i on i.joinkey = j.code
			where j.exam_id = $1::uuid order by j.used_at desc nulls first, j.created_at desc, j.code`, id)
		joinkeys, err = pgx.CollectRows(rows, pgx.RowToStructByPos[joinkey])
		return err
	})
	return map[string]any{"joinkeys": joinkeys}, err
}

const maxJoinkeys = 2000 // per exam, so that a script cannot fill the database

var errTooManyJoinkeys = &apiError{409, "too_many_joinkeys", "Mỗi bài có tối đa 2.000 mã làm bài."}

func (s *server) createJoinkeys(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Count int }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if body.Count < 1 || body.Count > 500 {
		return nil, errInvalidRequest
	}
	codes := make([]string, body.Count)
	for i := range codes {
		codes[i] = newCode()
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		id, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		var count int
		err = tx.QueryRow(ctx, `select count(*) from public.joinkeys where exam_id = $1::uuid`, id).Scan(&count)
		if err != nil {
			return err
		}
		if count+body.Count > maxJoinkeys {
			return errTooManyJoinkeys
		}
		_, err = tx.Exec(ctx, `insert into public.joinkeys (code, exam_id) select unnest($2::text[]), $1::uuid`, id, codes)
		return err
	})
	return struct{}{}, err
}
