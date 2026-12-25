package main

import (
	"context"
	"crypto/subtle"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

// The rules are in docs/email-design.md.
const (
	maxEmails        = 400 // in 24 hours, daily summaries not counted
	maxInvitesSent   = 100 // in 24 hours, per Lecturer
	maxEmailRunTime  = time.Minute
	emailSendTimeout = 10 * time.Second
)

var (
	errWrongSecret  = &apiError{401, "wrong_secret", "Sai mã bí mật."}
	errNoMailServer = &apiError{503, "no_mail_server", "Server chưa có SMTP_HOST."}
)

// outgoing is an email already marked as sent. undo clears the mark.
type outgoing struct {
	to            mail.Address
	subject, body string
	undo          string
	undoArgs      []any
}

// sendEmails is called by a scheduler every 15 minutes.
func (s *server) sendEmails(_ http.ResponseWriter, r *http.Request) (any, error) {
	want := "Bearer " + s.cronSecret
	if s.cronSecret == "" || subtle.ConstantTimeCompare([]byte(r.Header.Get("Authorization")), []byte(want)) == 0 {
		return nil, errWrongSecret
	}
	if s.send == nil {
		return nil, errNoMailServer
	}
	// A scheduler that hangs up must not stop the run between marking an email and sending it.
	ctx := context.WithoutCancel(r.Context())
	stop := time.Now().Add(maxEmailRunTime)
	if err := s.submitExpired(ctx, "true"); err != nil {
		return nil, err
	}
	if err := s.endStaleRooms(ctx); err != nil {
		return nil, err
	}
	if _, err := s.db.Exec(ctx, `delete from public.sent_emails where sent_at < now() - interval '2 days'`); err != nil {
		return nil, err
	}
	sent := 0
	for time.Now().Before(stop) {
		email, err := s.nextEmail(ctx)
		if err != nil {
			return nil, err
		}
		if email == nil {
			break
		}
		err = s.send(email.to, email.subject, email.body)
		if errors.Is(err, errRefused) {
			log.Printf("email dropped: %v", err)
			continue
		}
		if err != nil {
			_, undoErr := s.db.Exec(ctx, email.undo, email.undoArgs...)
			return nil, errors.Join(err, undoErr) // the next run tries again
		}
		sent++
	}
	return map[string]int{"sent": sent}, nil
}

// nextEmail marks one email as sent and returns it, or nil when there is none left.
func (s *server) nextEmail(ctx context.Context) (email *outgoing, err error) {
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var count int
		err := tx.QueryRow(ctx, `select count(*) from public.sent_emails where sent_at > now() - interval '1 day'`).Scan(&count)
		if err != nil {
			return err
		}
		kinds := []func(context.Context, pgx.Tx) (*outgoing, error){s.nextReminder, s.nextInvitation, s.nextSummary, s.nextScore}
		if count >= maxEmails {
			kinds = kinds[2:3]
		}
		for _, next := range kinds {
			email, err = next(ctx, tx)
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			email = nil
		}
		return nil
	})
	return email, err
}

///////// Invitations and reminders /////////

// Both need invitations as i and exams as e.
const declinedSQL = `(exists (select 1 from public.users u where lower(u.email) = i.email and not u.email_notifications)
	or exists (select 1 from public.invitations d join public.exams de on de.id = d.exam_id
	           where d.email = i.email and d.declined_at is not null and de.owner_id = e.owner_id))`

const hasSubmittedSQL = `(exists (select 1 from public.attempts a join public.users u on u.id = a.learner_id
	           where a.exam_id = i.exam_id and lower(u.email) = i.email and a.submitted_at is not null)
	or exists (select 1 from public.joinkeys k left join public.attempts a on a.id = k.attempt_id
	           where k.code = i.joinkey and k.used_at is not null and (a.id is null or a.submitted_at is not null)))`

func (s *server) nextInvitation(ctx context.Context, tx pgx.Tx) (*outgoing, error) {
	var id string
	err := tx.QueryRow(ctx, `
		with next as (
		  select i.id, e.owner_id
		  from public.invitations i join public.exams e on e.id = i.exam_id
		  where i.invited_at is null
		    and e.access <> 'private' and (e.closes_at is null or e.closes_at > now())
		    and not `+declinedSQL+`
		    and (select count(*) from public.sent_emails
		         where user_id = e.owner_id and kind = 'invite' and sent_at > now() - interval '1 day') < $1::int
		  order by i.created_at, i.id limit 1
		  for update of i skip locked
		), logged as (
		  insert into public.sent_emails (user_id, kind) select owner_id, 'invite' from next
		)
		update public.invitations i set invited_at = now() from next where i.id = next.id returning i.id::text`,
		maxInvitesSent).Scan(&id)
	if err != nil {
		return nil, err
	}
	v, err := loadInvitation(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	var b strings.Builder
	fmt.Fprintf(&b, "%s mời bạn làm bài \"%s\".\n", v.owner, v.title)
	if v.opensAt != nil && v.opensAt.After(time.Now()) {
		fmt.Fprintf(&b, "Mở lúc: %s.\n", emailTime(*v.opensAt))
	}
	if v.closesAt != nil {
		fmt.Fprintf(&b, "Hạn nộp: %s.\n", emailTime(*v.closesAt))
	}
	b.WriteString("\n" + s.takeLines(v, " (chỉ dùng được một lần, đừng chia sẻ)") + s.declineLine(v))
	return &outgoing{mail.Address{Address: v.email}, "Mời làm bài: " + v.title, b.String(),
		`update public.invitations set invited_at = null where id = $1::uuid`, []any{id}}, nil
}

func (s *server) nextReminder(ctx context.Context, tx pgx.Tx) (*outgoing, error) {
	var id string
	err := tx.QueryRow(ctx, `
		with next as (
		  select i.id, e.owner_id
		  from public.invitations i join public.exams e on e.id = i.exam_id
		  where i.reminded_at is null and i.invited_at < now() - interval '12 hours'
		    and e.access <> 'private' and (e.opens_at is null or e.opens_at <= now())
		    and e.closes_at > now() and e.closes_at < now() + interval '24 hours'
		    and not `+declinedSQL+` and not `+hasSubmittedSQL+`
		  order by e.closes_at, i.id limit 1
		  for update of i skip locked
		), logged as (
		  insert into public.sent_emails (user_id, kind) select owner_id, 'remind' from next
		)
		update public.invitations i set reminded_at = now() from next where i.id = next.id returning i.id::text`).Scan(&id)
	if err != nil {
		return nil, err
	}
	v, err := loadInvitation(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	body := fmt.Sprintf("Bài \"%s\" sẽ đóng lúc %s và bạn chưa nộp bài.\n\n", v.title, emailTime(*v.closesAt)) +
		s.takeLines(v, "") + "\nNếu bạn đã làm bài khi chưa đăng nhập, hãy bỏ qua thư này." + s.declineLine(v)
	return &outgoing{mail.Address{Address: v.email}, "Sắp hết hạn: " + v.title, body,
		`update public.invitations set reminded_at = null where id = $1::uuid`, []any{id}}, nil
}

type invited struct {
	id, email, owner, title, code string
	opensAt, closesAt             *time.Time
	needsSafekey, needsJoinkey    bool
	joinkey                       *string
}

// loadInvitation also gives the person a joinkey if the test needs one.
func loadInvitation(ctx context.Context, tx pgx.Tx, id string) (v invited, err error) {
	v.id = id
	var examID string
	err = tx.QueryRow(ctx, `
		select i.email, u.name, e.title, e.code, e.opens_at, e.closes_at, e.safekey is not null, e.require_joinkey,
		       i.joinkey, e.id::text
		from public.invitations i join public.exams e on e.id = i.exam_id join public.users u on u.id = e.owner_id
		where i.id = $1::uuid`, id).Scan(&v.email, &v.owner, &v.title, &v.code, &v.opensAt, &v.closesAt,
		&v.needsSafekey, &v.needsJoinkey, &v.joinkey, &examID)
	if err != nil {
		return v, err
	}
	v.owner, v.title = emailText(v.owner), emailText(v.title)
	if v.needsJoinkey && v.joinkey == nil {
		code := newCode()
		v.joinkey = &code
		if _, err := tx.Exec(ctx, `insert into public.joinkeys (code, exam_id) values ($1, $2::uuid)`, code, examID); err != nil {
			return v, err
		}
		_, err = tx.Exec(ctx, `update public.invitations set joinkey = $2 where id = $1::uuid`, id, code)
	}
	return v, err
}

// takeLines tells how to open the test. It ends with a line break.
func (s *server) takeLines(v invited, joinkeyNote string) string {
	lines := "Làm bài: " + s.appURL + "/bai/" + v.code + "\n"
	if v.needsJoinkey {
		lines += "Mã làm bài của bạn: " + *v.joinkey + joinkeyNote + "\n"
	}
	if v.needsSafekey {
		lines += "Bài này cần mã khóa do giảng viên cung cấp.\n"
	}
	return lines
}

func (s *server) declineLine(v invited) string {
	return "\nKhông muốn nhận thư từ " + v.owner + " nữa: " + s.appURL + "/invitations/" + v.id + "/decline\n"
}

///////// Daily summary /////////

// nextSummary counts the submissions since the last summary up to midnight in Vietnam.
func (s *server) nextSummary(ctx context.Context, tx pgx.Tx) (*outgoing, error) {
	var id, email, name string
	var since, until time.Time
	err := tx.QueryRow(ctx, `
		with day as (
		  select date_trunc('day', now(), 'Asia/Ho_Chi_Minh') as today
		), next as (
		  select u.id, u.digest_sent_at as since, day.today as until
		  from public.users u, day
		  where u.role = 'lecturer' and u.email is not null and u.email_notifications and now() >= day.today + interval '7 hours'
		    and exists (select 1 from public.attempts a join public.exams e on e.id = a.exam_id
		                where e.owner_id = u.id and a.retry_of is null
		                  and a.submitted_at >= u.digest_sent_at and a.submitted_at < day.today)
		  order by u.digest_sent_at, u.id limit 1
		  for update of u skip locked
		)
		update public.users u set digest_sent_at = next.until from next where u.id = next.id
		returning u.id::text, u.email, u.name, next.since, next.until`).Scan(&id, &email, &name, &since, &until)
	if err != nil {
		return nil, err
	}
	rows, _ := tx.Query(ctx, `
		select e.title, count(*) from public.exams e join public.attempts a on a.exam_id = e.id
		where e.owner_id = $1::uuid and a.retry_of is null
		  and a.submitted_at >= $2::timestamptz and a.submitted_at < $3::timestamptz
		group by e.id order by e.title, e.id`, id, since, until)
	var title, lines string
	var count, total int
	if _, err := pgx.ForEachRow(rows, []any{&title, &count}, func() error {
		lines += fmt.Sprintf("- %s: %d bài\n", emailText(title), count)
		total += count
		return nil
	}); err != nil {
		return nil, err
	}
	return &outgoing{mail.Address{Name: name, Address: email},
		fmt.Sprintf("%d bài nộp mới ngày %s", total, until.Add(-time.Second).In(vietnam).Format("02/01/2006")),
		fmt.Sprintf("Chào %s,\n\n%s\nXem kết quả: %s/bai-kiem-tra\n%s", emailText(name), lines, s.appURL, s.settingsLine()),
		`update public.users set digest_sent_at = $2::timestamptz where id = $1::uuid`, []any{id, since}}, nil
}

///////// Scores /////////

// nextScore joins all unreported attempts of one Learner at one test.
func (s *server) nextScore(ctx context.Context, tx pgx.Tx) (*outgoing, error) {
	type reported struct {
		ID, ExamID, LearnerID string
		SubmittedAt           time.Time
		Score, MaxScore       float64
	}
	rows, _ := tx.Query(ctx, `
		with released as (
		  select a.id, a.learner_id, a.exam_id,
		         case e.show_score when 'after_close' then greatest(a.submitted_at, e.closes_at, a.graded_at)
		                           else greatest(a.submitted_at, a.graded_at) end as released_at
		  from public.attempts a join public.exams e on e.id = a.exam_id
		  where a.score is not null and a.result_emailed_at is null and a.retry_of is null and e.email_scores
		    and (e.show_score = 'after_submit' or public.exam_finished(e.id))
		), next as (
		  select r.learner_id, r.exam_id
		  from released r join public.users u on u.id = r.learner_id
		  where r.released_at > now() - interval '2 days' and u.email is not null and u.email_notifications
		    and (select count(*) from public.sent_emails
		         where user_id = u.id and kind = 'score' and sent_at > now() - interval '1 day') < 10
		  order by r.released_at, r.id limit 1
		  for update of u skip locked
		), logged as (
		  insert into public.sent_emails (user_id, kind) select learner_id, 'score' from next
		), marked as (
		  update public.attempts a set result_emailed_at = now()
		  from next, released r
		  where r.id = a.id and r.learner_id = next.learner_id and r.exam_id = next.exam_id
		    and r.released_at > now() - interval '2 days' and a.result_emailed_at is null
		  returning a.id, a.exam_id, a.learner_id, a.submitted_at, a.score, a.max_score
		)
		select id::text, exam_id::text, learner_id::text, submitted_at, score::float8, max_score::float8
		from marked order by submitted_at`)
	attempts, err := pgx.CollectRows(rows, pgx.RowToStructByPos[reported])
	if err != nil {
		return nil, err
	}
	if len(attempts) == 0 {
		return nil, pgx.ErrNoRows
	}
	var name, email, title string
	err = tx.QueryRow(ctx, `select u.name, u.email, e.title from public.users u, public.exams e
		where u.id = $1::uuid and e.id = $2::uuid`, attempts[0].LearnerID, attempts[0].ExamID).Scan(&name, &email, &title)
	if err != nil {
		return nil, err
	}
	title = emailText(title)
	ids, lines := make([]string, len(attempts)), ""
	for i, a := range attempts {
		ids[i] = a.ID
		lines += fmt.Sprintf("- %s: %s/%s điểm\n", emailTime(a.SubmittedAt), emailPoints(a.Score), emailPoints(a.MaxScore))
	}
	result := fmt.Sprintf("Bạn đã làm bài \"%s\" %d lượt:\n\n%s", title, len(attempts), lines)
	page := "/bai-da-lam"
	if a := attempts[0]; len(attempts) == 1 {
		page += "/" + a.ID
		result = fmt.Sprintf("Bạn được %s/%s điểm bài \"%s\", nộp lúc %s.\n",
			emailPoints(a.Score), emailPoints(a.MaxScore), title, emailTime(a.SubmittedAt))
	}
	return &outgoing{mail.Address{Name: name, Address: email}, "Kết quả: " + title,
		fmt.Sprintf("Chào %s,\n\n%s\nXem lại bài làm: %s\n%s", emailText(name), result, s.appURL+page, s.settingsLine()),
		`update public.attempts set result_emailed_at = null where id = any($1::uuid[])`, []any{ids}}, nil
}

///////// Text /////////

func (s *server) settingsLine() string {
	return "\nTắt email thông báo: " + s.appURL + "/settings\n"
}

var vietnam = time.FixedZone("ICT", 7*3600)

func emailTime(t time.Time) string { return t.In(vietnam).Format("15:04 ngày 02/01/2006") }

// emailPoints writes 8,5 or -1,25, with at most two decimals.
func emailPoints(value float64) string {
	text := strings.TrimRight(strings.TrimRight(strconv.FormatFloat(value, 'f', 2, 64), "0"), ".")
	if text == "-0" {
		text = "0"
	}
	return strings.Replace(text, ".", ",", 1)
}

// emailText puts a name on one line and shortens it, so that it cannot carry a message of its own.
func emailText(text string) string {
	runes := []rune(strings.Join(strings.Fields(text), " "))
	if len(runes) > 100 {
		return string(runes[:99]) + "…"
	}
	return string(runes)
}
