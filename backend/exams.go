package main

import (
	"context"
	"errors"
	"log"
	"net"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
)

type examSummary struct {
	Code             string     `json:"code"`
	Title            string     `json:"title"`
	Mode             string     `json:"mode"`
	Owner            string     `json:"owner"`
	QuestionCount    int        `json:"questionCount"`
	TimeLimitMinutes *int       `json:"timeLimitMinutes"`
	OpensAt          *time.Time `json:"opensAt"`
	ClosesAt         *time.Time `json:"closesAt"`
	NeedsSignIn      bool       `json:"needsSignIn"`
	NeedsSafekey     bool       `json:"needsSafekey"`
	NeedsJoinkey     bool       `json:"needsJoinkey"`
}

type examInfo struct {
	examSummary
	State              string          `json:"state"`
	Description        string          `json:"description"`
	Rules              string          `json:"rules"`
	InfoFields         []string        `json:"infoFields"`
	MaxAttempts        *int            `json:"maxAttempts"`
	Display            string          `json:"display"`
	QuestionsPerPage   *int            `json:"questionsPerPage"`
	QuestionSeconds    *int            `json:"questionSeconds"` // arena only
	TotalPoints        *float64        `json:"totalPoints"`
	PenalizeWrong      bool            `json:"penalizeWrong"`
	PenaltyRate        *float64        `json:"penaltyRate"`
	HasMultipleAnswers bool            `json:"hasMultipleAnswers"`
	QuestionTypes      []string        `json:"questionTypes"`
	TrueFalseScale     string          `json:"trueFalseScale"`
	ShowScore          string          `json:"showScore"`
	ShowAnswers        string          `json:"showAnswers"`
	AttemptsUsed       *int            `json:"attemptsUsed"`
	Attempt            *attemptSummary `json:"attempt"`
	Live               bool            `json:"live"`     // an arena for the whole class at once, see live.go
	RoomOpen           bool            `json:"roomOpen"` // the Lecturer lets people in

	id, packageID, bankID, access, scoring string
	safekey                                *string
	shuffleQuestions, shuffleOptions       bool
	multiplyByLevel                        bool
	hiddenReason                           *string
}

type attemptSummary struct {
	Submitted      bool   `json:"submitted"`
	Guest          bool   `json:"guest"`
	LearnerName    string `json:"learnerName"`
	Answered       int    `json:"answered"`
	QuestionCount  int    `json:"questionCount"`
	SecondsLeft    *int   `json:"secondsLeft"`
	InUseElsewhere bool   `json:"inUseElsewhere"`
}

// The pool of a part follows the same rules as drawSQL in attempts.go.
const examSQL = `
select e.code, e.title, e.mode, u.name, parts.question_count,
       e.time_limit_minutes, e.opens_at, e.closes_at,
       not e.allow_guests or parts.has_split, e.safekey is not null, e.require_joinkey,
       ` + examStateSQL + `,
       e.description, e.rules, e.info_fields, e.max_attempts, e.display, e.questions_per_page, e.question_seconds,
       e.total_points::float8, e.penalize_wrong, e.penalty_rate::float8, parts.has_multiple,
       array(select distinct unnest(string_to_array(parts.types, ',')) order by 1), e.true_false_scale,
       e.show_score, e.show_answers,
       e.id::text, e.package_id::text, p.bank_id::text, e.access, e.scoring, e.safekey,
       e.shuffle_questions, e.shuffle_options, e.multiply_by_level, e.hidden_reason,
       e.live, exists (select 1 from public.live_rooms where exam_id = e.id and ended_at is null)
from public.exams e
join public.users u on u.id = e.owner_id
join public.packages p on p.id = e.package_id
cross join lateral (
  select coalesce(sum(case when pp.draw = 'all' then pool.size
                           else pp.draw_count * coalesce(pp.group_size, 1) end), 0)::int as question_count,
         coalesce(bool_or(pp.draw = 'split'), false) as has_split,
         coalesce(bool_or(pool.has_multiple), false) as has_multiple,
         string_agg(pool.types, ',') as types
  from public.package_parts pp
  cross join lateral (
    select coalesce(sum(unit.size), 0) as size, bool_or(unit.has_multiple) as has_multiple,
           string_agg(distinct unit.types, ',') as types
    from (
      select count(*) as size, bool_or((q.content ->> 'multiple')::boolean) as has_multiple,
             string_agg(distinct q.type, ',') as types
      from public.questions q
      left join public.question_groups g on g.id = q.group_id
      where q.bank_id = p.bank_id and q.status <> 'archived'
        and (pp.chapter_id is null or coalesce(g.chapter_id, q.chapter_id) = pp.chapter_id)
        and (pp.level is null or (case when g.id is null then q.level else g.level end) = pp.level)
      group by coalesce(q.group_id, q.id), q.group_id is null
      having bool_and(q.status = 'active')
        and (pp.type is null or bool_and(q.type = pp.type))
        and (pp.draw = 'all' or case when q.group_id is null then pp.group_size is null
                                     else count(*) = pp.group_size end)
    ) unit
  ) pool
  where pp.package_id = p.id
) parts
where `

func scanExam(row pgx.CollectableRow) (examInfo, error) {
	var e examInfo
	err := row.Scan(&e.Code, &e.Title, &e.Mode, &e.Owner, &e.QuestionCount,
		&e.TimeLimitMinutes, &e.OpensAt, &e.ClosesAt,
		&e.NeedsSignIn, &e.NeedsSafekey, &e.NeedsJoinkey,
		&e.State, &e.Description, &e.Rules, &e.InfoFields, &e.MaxAttempts, &e.Display, &e.QuestionsPerPage, &e.QuestionSeconds,
		&e.TotalPoints, &e.PenalizeWrong, &e.PenaltyRate, &e.HasMultipleAnswers,
		&e.QuestionTypes, &e.TrueFalseScale,
		&e.ShowScore, &e.ShowAnswers,
		&e.id, &e.packageID, &e.bankID, &e.access, &e.scoring, &e.safekey,
		&e.shuffleQuestions, &e.shuffleOptions, &e.multiplyByLevel, &e.hiddenReason,
		&e.Live, &e.RoomOpen)
	return e, err
}

func findExam(ctx context.Context, db querier, code string) (examInfo, error) {
	if !fullCodePattern.MatchString(code) {
		return examInfo{}, errNotFound
	}
	rows, _ := db.Query(ctx, examSQL+`e.code = $1`, code)
	exam, err := pgx.CollectExactlyOneRow(rows, scanExam)
	if errors.Is(err, pgx.ErrNoRows) {
		return exam, errNotFound
	}
	return exam, err
}

func (s *server) listExams(_ http.ResponseWriter, r *http.Request) (any, error) {
	query := strings.TrimSpace(r.URL.Query().Get("q"))
	if !utf8.ValidString(query) || strings.ContainsRune(query, 0) { // Postgres refuses both
		return nil, errInvalidRequest
	}
	rows, _ := s.db.Query(r.Context(), examSQL+`e.access = 'public'
		and (e.closes_at is null or now() < e.closes_at)
		and strpos(lower(e.title), lower($1)) > 0
		order by e.created_at desc, e.id limit 50`, query)
	exams, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (examSummary, error) {
		exam, err := scanExam(row)
		return exam.examSummary, err
	})
	return map[string]any{"exams": exams}, err
}

func (s *server) getExam(_ http.ResponseWriter, r *http.Request) (any, error) {
	exam, err := findExam(r.Context(), s.db, examCode(r))
	if err != nil {
		return nil, err
	}
	switch u, err := s.currentUser(r); {
	case err == nil:
		used, _, err := attemptsUsed(r.Context(), s.db, exam.id, u.ID)
		if err != nil {
			return nil, err
		}
		exam.AttemptsUsed = &used
		if exam.NeedsJoinkey {
			skips, err := skipsJoinkey(r.Context(), s.db, exam.id, u.ID)
			if err != nil {
				return nil, err
			}
			exam.NeedsJoinkey = !skips
		}
	case !errors.Is(err, errNotSignedIn):
		return nil, err
	}
	err = s.withAttempt(r, func(tx pgx.Tx, a *attempt) error {
		exam.Attempt = &attemptSummary{
			Submitted:      a.submittedAt != nil,
			Guest:          a.resumeCode != nil,
			LearnerName:    a.learnerName,
			SecondsLeft:    a.secondsLeft,
			InUseElsewhere: a.usedByOther(r.URL.Query().Get("deviceId")),
		}
		return tx.QueryRow(r.Context(), `
			select count(*) filter (where aq.answer is not null and case q.type
			         when 'true_false' then (select count(*) from jsonb_object_keys(aq.answer -> 'statements'))
			           = jsonb_array_length(q.content -> 'statements')
			         when 'fill_blank' then (select count(*) from jsonb_object_keys(aq.answer -> 'blanks'))
			           = jsonb_array_length(q.content -> 'blanks')
			         when 'matching' then (select count(*) from jsonb_object_keys(aq.answer -> 'pairs'))
			           = jsonb_array_length(q.content -> 'left')
			         when 'ordering' then jsonb_array_length(aq.answer -> 'order') = jsonb_array_length(q.content -> 'items')
			         else true end), count(*)
			from public.attempt_questions aq join public.questions q on q.id = aq.question_id
			where aq.attempt_id = $1::uuid`, a.id).Scan(&exam.Attempt.Answered, &exam.Attempt.QuestionCount)
	})
	if errors.Is(err, errNoAttempt) {
		err = nil
	}
	if err == nil && exam.Attempt == nil && exam.access == "private" {
		err = errNotFound
	}
	return exam, err
}

var (
	examCodePattern  = regexp.MustCompile(`^(EX|PR|CT)([A-HJ-NP-Z2-9]{12})$`)
	fullCodePattern  = regexp.MustCompile(`^[A-Z]{2}-[A-Z0-9]{12}$`)
	classCodePattern = regexp.MustCompile(`^LH-?([A-HJ-NP-Z2-9]{8})$`)
	shortCodePattern = regexp.MustCompile(`^[A-Z0-9]{8}$`)
)

// cleanCode ignores case, spaces and dashes, and puts the dash of a test or class code back.
func cleanCode(code string) string {
	code = strings.ToUpper(strings.ReplaceAll(strings.Join(strings.Fields(code), ""), "-", ""))
	return classCodePattern.ReplaceAllString(examCodePattern.ReplaceAllString(code, "$1-$2"), "LH-$1")
}

func examCode(r *http.Request) string { return cleanCode(r.PathValue("code")) }

func (s *server) enterCode(w http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ Code string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	ctx, code := r.Context(), cleanCode(body.Code)
	var kind, exam string
	if classCodePattern.MatchString(code) { // the page of the class says whether the code is right
		return map[string]string{"kind": "class", "classCode": code}, nil
	}
	if !shortCodePattern.MatchString(code) {
		found, err := findExam(ctx, s.db, code)
		if err != nil {
			return nil, err
		}
		if found.access == "private" {
			return nil, errNotFound
		}
		return map[string]string{"kind": "exam", "examCode": found.Code}, nil
	}

	if err := s.checkTries(r); err != nil {
		return nil, err
	}
	var attemptID string
	err := s.db.QueryRow(ctx, `
		select 'resume', e.code, a.id::text from public.attempts a join public.exams e on e.id = a.exam_id
		where a.resume_code = $1 and a.submitted_at is null and a.learner_id is null
		  and not `+expiredSQL, // opening an expired attempt submits it, which would show the answers
		code).Scan(&kind, &exam, &attemptID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = s.db.QueryRow(ctx, `
			select 'joinkey', e.code from public.joinkeys j join public.exams e on e.id = j.exam_id
			where j.code = $1 and e.access <> 'private'`, code).Scan(&kind, &exam)
	}
	if errors.Is(err, pgx.ErrNoRows) {
		s.recordFailedTry(r)
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	if attemptID != "" {
		s.setAttemptCookie(w, exam, attemptID)
	}
	return map[string]string{"kind": kind, "examCode": exam}, nil
}

// checkTries limits guessing of short codes. A whole class often shares one address, so the limit is loose.
// shortcut: parallel guesses can pass the check together, reserve a row first if someone abuses it.
func (s *server) checkTries(r *http.Request) error {
	var tries int
	err := s.db.QueryRow(r.Context(), `select count(*) from public.failed_codes
		where ip = $1 and failed_at > now() - interval '10 minutes'`, clientIP(r)).Scan(&tries)
	if err == nil && tries >= 60 {
		return errTooManyTries
	}
	return err
}

func (s *server) recordFailedTry(r *http.Request) {
	_, err := s.db.Exec(r.Context(), `with old as (
			delete from public.failed_codes where failed_at < now() - interval '1 day'
		) insert into public.failed_codes (ip) values ($1)`, clientIP(r))
	if err != nil {
		log.Printf("record failed code: %v", err)
	}
}

const maxStartsPerDay = 2000 // a whole school can share one address

// checkStarts keeps a script from filling the database with new attempts.
// shortcut: parallel starts can pass the limit together by a few, lock a row if that costs too much.
func (s *server) checkStarts(r *http.Request) error {
	_, err := s.db.Exec(r.Context(), `delete from public.attempt_starts where started_at < now() - interval '1 day'`)
	if err != nil {
		return err
	}
	var starts int
	err = s.db.QueryRow(r.Context(), `select count(*) from public.attempt_starts where ip = $1`, clientIP(r)).Scan(&starts)
	if err == nil && starts >= maxStartsPerDay {
		return errTooManyStarts
	}
	return err
}

// recordStart runs in the transaction of the new attempt, so a refused start does not count.
func recordStart(ctx context.Context, tx pgx.Tx, r *http.Request) error {
	_, err := tx.Exec(ctx, `insert into public.attempt_starts (ip) values ($1)`, clientIP(r))
	return err
}

// clientIP trusts X-Forwarded-For, so whatever stands in front of this server must overwrite the header, as Vercel does.
// One IPv6 customer gets at least a /64 network, so all of its addresses count as one.
func clientIP(r *http.Request) string {
	hops := strings.Split(r.Header.Get("X-Forwarded-For"), ",")
	ip := net.ParseIP(strings.TrimSpace(hops[len(hops)-1]))
	if ip == nil {
		host, _, _ := net.SplitHostPort(r.RemoteAddr)
		return host
	}
	if ip.To4() == nil {
		return ip.Mask(net.CIDRMask(64, 128)).String()
	}
	return ip.String()
}
