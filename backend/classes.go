package main

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	maxMembers    = 500 // per class
	maxClassExams = 100 // per class
	maxClasses    = 200 // per Lecturer
)

var (
	errClassNotFound    = &apiError{404, "class_not_found", "Không tìm thấy lớp này. Kiểm tra lại mã, hoặc hỏi giáo viên xem lớp còn nhận học sinh không."}
	errOwnClass         = &apiError{409, "own_class", "Bạn là giáo viên của lớp này."}
	errClassFull        = &apiError{409, "class_full", "Lớp đã đủ 500 học sinh."}
	errTooManyClasses   = &apiError{409, "too_many_classes", "Mỗi giáo viên có tối đa 200 lớp."}
	errTooManyClassExam = &apiError{409, "too_many_class_exams", "Mỗi lớp được giao tối đa 100 bài."}
)

func newClassCode() string { return "LH-" + newCode() }

///////// Lecturer /////////

func (s *server) listOwnClasses(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	type listedClass struct {
		ID          string `json:"id"`
		Title       string `json:"title"`
		Code        string `json:"code"`
		Open        bool   `json:"open"`
		MemberCount int    `json:"memberCount"`
		ExamCount   int    `json:"examCount"`
	}
	rows, _ := s.db.Query(r.Context(), `
		select id::text, title, code, open,
		       (select count(*) from public.class_members where class_id = c.id),
		       (select count(*) from public.class_exams where class_id = c.id)
		from public.classes c where owner_id = $1::uuid order by created_at desc, id`, owner.ID)
	classes, err := pgx.CollectRows(rows, pgx.RowToStructByPos[listedClass])
	return map[string]any{"classes": classes}, err
}

func (s *server) createClass(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Title string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	title, err := cleanTitle(body.Title)
	if err != nil {
		return nil, err
	}
	// shortcut: parallel requests can pass the limit together by a few, lock a row if that costs too much.
	var id string
	err = s.db.QueryRow(r.Context(), `insert into public.classes (owner_id, title, code)
		select $1::uuid, $2, $3 where (select count(*) from public.classes where owner_id = $1::uuid) < $4::int
		returning id::text`, owner.ID, title, newClassCode(), maxClasses).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errTooManyClasses
	}
	return map[string]string{"id": id}, err
}

// withOwnClass locks the class in the path, which this Lecturer must own.
func (s *server) withOwnClass(r *http.Request, handle func(tx pgx.Tx, id, ownerID string) error) error {
	owner, err := s.lecturer(r)
	if err != nil {
		return err
	}
	id := r.PathValue("class")
	if !uuidPattern.MatchString(id) {
		return errClassNotFound
	}
	return s.begin(r.Context(), func(tx pgx.Tx) error {
		err := tx.QueryRow(r.Context(), `select id::text from public.classes
			where id = $1::uuid and owner_id = $2::uuid for no key update`, id, owner.ID).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return errClassNotFound
		}
		if err != nil {
			return err
		}
		return handle(tx, id, owner.ID)
	})
}

func (s *server) updateClass(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct {
		Title   string
		Open    bool
		NewCode bool
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	title, err := cleanTitle(body.Title)
	if err != nil {
		return nil, err
	}
	return struct{}{}, s.withOwnClass(r, func(tx pgx.Tx, id, _ string) error {
		_, err := tx.Exec(r.Context(), `update public.classes set title = $2, open = $3,
			code = case when $4::boolean then $5 else code end where id = $1::uuid`,
			id, title, body.Open, body.NewCode, newClassCode())
		return err
	})
}

// deleteClass keeps the tests and the attempts.
func (s *server) deleteClass(_ http.ResponseWriter, r *http.Request) (any, error) {
	return struct{}{}, s.withOwnClass(r, func(tx pgx.Tx, id, _ string) error {
		_, err := tx.Exec(r.Context(), `delete from public.classes where id = $1::uuid`, id)
		return err
	})
}

func (s *server) removeMember(_ http.ResponseWriter, r *http.Request) (any, error) {
	member := r.PathValue("member")
	if !uuidPattern.MatchString(member) {
		return nil, errInvalidRequest
	}
	return struct{}{}, s.withOwnClass(r, func(tx pgx.Tx, id, _ string) error {
		_, err := tx.Exec(r.Context(), `delete from public.class_members
			where class_id = $1::uuid and user_id = $2::uuid`, id, member)
		return err
	})
}

func (s *server) assignExams(_ http.ResponseWriter, r *http.Request) (any, error) {
	var body struct{ ExamIDs []string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	slices.Sort(body.ExamIDs)
	body.ExamIDs = slices.Compact(body.ExamIDs)
	if len(body.ExamIDs) == 0 {
		return nil, errInvalidRequest
	}
	for _, exam := range body.ExamIDs {
		if !uuidPattern.MatchString(exam) {
			return nil, errExamNotFound
		}
	}
	ctx := r.Context()
	return struct{}{}, s.withOwnClass(r, func(tx pgx.Tx, id, ownerID string) error {
		var owned, count int
		err := tx.QueryRow(ctx, `select count(*) from public.exams where id = any($1::uuid[]) and owner_id = $2::uuid`,
			body.ExamIDs, ownerID).Scan(&owned)
		if err != nil {
			return err
		}
		if owned != len(body.ExamIDs) {
			return errExamNotFound
		}
		_, err = tx.Exec(ctx, `insert into public.class_exams (class_id, exam_id)
			select $1::uuid, unnest($2::uuid[]) on conflict do nothing`, id, body.ExamIDs)
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `select count(*) from public.class_exams where class_id = $1::uuid`, id).Scan(&count)
		if err == nil && count > maxClassExams {
			return errTooManyClassExam
		}
		return err
	})
}

func (s *server) unassignExam(_ http.ResponseWriter, r *http.Request) (any, error) {
	exam := r.PathValue("exam")
	if !uuidPattern.MatchString(exam) {
		return nil, errExamNotFound
	}
	return struct{}{}, s.withOwnClass(r, func(tx pgx.Tx, id, _ string) error {
		_, err := tx.Exec(r.Context(), `delete from public.class_exams
			where class_id = $1::uuid and exam_id = $2::uuid`, id, exam)
		return err
	})
}

type classMember struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	Email    *string   `json:"email"` // the username if there is no email
	JoinedAt time.Time `json:"joinedAt"`
}

type classExam struct {
	ID       string     `json:"id"`
	Code     string     `json:"code"`
	Title    string     `json:"title"`
	Mode     string     `json:"mode"`
	Access   string     `json:"access"`
	State    string     `json:"state"`
	OpensAt  *time.Time `json:"opensAt"`
	ClosesAt *time.Time `json:"closesAt"`
}

// classResult is what one member did at one test. There is none for a member who has not started.
type classResult struct {
	MemberID  string   `json:"memberId"`
	ExamID    string   `json:"examId"`
	Running   bool     `json:"running"`
	Submitted int      `json:"submitted"` // number of attempts
	Score     *float64 `json:"score"`     // of the best attempt, null if none is submitted and graded
	MaxScore  *float64 `json:"maxScore"`
}

const examStateSQL = `case when now() < e.opens_at then 'not_open' when now() >= e.closes_at then 'closed' else 'open' end`

// bestScoreSQL needs a group of attempts as a. It skips attempts that still wait for a grade.
const bestScoreSQL = `(array_agg(a.score::float8 order by a.score / a.max_score desc, a.id) filter (where a.score is not null))[1],
	(array_agg(a.max_score::float8 order by a.score / a.max_score desc, a.id) filter (where a.score is not null))[1]`

func (s *server) getOwnClass(_ http.ResponseWriter, r *http.Request) (any, error) {
	var c struct {
		ID      string        `json:"id"`
		Title   string        `json:"title"`
		Code    string        `json:"code"`
		Open    bool          `json:"open"`
		Members []classMember `json:"members"`
		Exams   []classExam   `json:"exams"` // in the order they were assigned
		Results []classResult `json:"results"`
	}
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	ctx, id := r.Context(), r.PathValue("class")
	if !uuidPattern.MatchString(id) {
		return nil, errClassNotFound
	}
	err = s.db.QueryRow(ctx, `select id::text, title, code, open from public.classes
		where id = $1::uuid and owner_id = $2::uuid`, id, owner.ID).Scan(&c.ID, &c.Title, &c.Code, &c.Open)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errClassNotFound
	}
	if err != nil {
		return nil, err
	}
	if err := s.submitExpired(ctx, `a.exam_id in (select exam_id from public.class_exams where class_id = $1::uuid)`, id); err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(ctx, `select u.id::text, u.name, coalesce(u.email, u.username), m.joined_at
		from public.class_members m join public.users u on u.id = m.user_id
		where m.class_id = $1::uuid order by m.joined_at, u.id`, id)
	if c.Members, err = pgx.CollectRows(rows, pgx.RowToStructByPos[classMember]); err != nil {
		return nil, err
	}
	rows, _ = s.db.Query(ctx, `select e.id::text, e.code, e.title, e.mode, e.access, `+examStateSQL+`, e.opens_at, e.closes_at
		from public.class_exams ce join public.exams e on e.id = ce.exam_id
		where ce.class_id = $1::uuid order by ce.assigned_at, e.created_at, e.id`, id)
	if c.Exams, err = pgx.CollectRows(rows, pgx.RowToStructByPos[classExam]); err != nil {
		return nil, err
	}
	rows, _ = s.db.Query(ctx, `
		select a.learner_id::text, a.exam_id::text, bool_or(a.submitted_at is null), count(a.submitted_at), `+bestScoreSQL+`
		from public.class_exams ce
		join public.class_members m on m.class_id = ce.class_id
		join public.attempts a on a.exam_id = ce.exam_id and a.learner_id = m.user_id
		where ce.class_id = $1::uuid and a.retry_of is null
		group by a.learner_id, a.exam_id`, id)
	c.Results, err = pgx.CollectRows(rows, pgx.RowToStructByPos[classResult])
	return c, err
}

///////// Learner /////////

// findClass finds a class by its code. A closed class exists only for its members.
func (s *server) findClass(r *http.Request, code, userID string) (id, title, owner string, joined bool, err error) {
	if err := s.checkTries(r); err != nil {
		return "", "", "", false, err
	}
	err = s.db.QueryRow(r.Context(), `
		select id, title, name, joined from (
		  select c.id::text, c.title, u.name, c.open, exists (
		    select 1 from public.class_members where class_id = c.id and user_id = nullif($2, '')::uuid) as joined
		  from public.classes c join public.users u on u.id = c.owner_id where c.code = $1) found
		where open or joined`, code, userID).Scan(&id, &title, &owner, &joined)
	if errors.Is(err, pgx.ErrNoRows) {
		s.recordFailedTry(r)
		err = errClassNotFound
	}
	return id, title, owner, joined, err
}

// getClass is shown before joining, also without an account.
func (s *server) getClass(_ http.ResponseWriter, r *http.Request) (any, error) {
	userID := ""
	switch u, err := s.currentUser(r); {
	case err == nil:
		userID = u.ID
	case !errors.Is(err, errNotSignedIn):
		return nil, err
	}
	code := cleanCode(r.PathValue("class"))
	_, title, owner, joined, err := s.findClass(r, code, userID)
	return map[string]any{"code": code, "title": title, "owner": owner, "joined": joined, "signedIn": userID != ""}, err
}

func (s *server) joinClass(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Code string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	id, _, _, joined, err := s.findClass(r, cleanCode(body.Code), user.ID)
	if err != nil || joined {
		return struct{}{}, err
	}
	ctx := r.Context()
	return struct{}{}, pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		var own, open bool
		var count int
		err := tx.QueryRow(ctx, `select owner_id = $2::uuid, open from public.classes where id = $1::uuid for no key update`,
			id, user.ID).Scan(&own, &open)
		if errors.Is(err, pgx.ErrNoRows) || err == nil && !open {
			return errClassNotFound
		}
		if err != nil {
			return err
		}
		if own {
			return errOwnClass
		}
		_, err = tx.Exec(ctx, `insert into public.class_members (class_id, user_id) values ($1::uuid, $2::uuid)
			on conflict do nothing`, id, user.ID)
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `select count(*) from public.class_members where class_id = $1::uuid`, id).Scan(&count)
		if err == nil && count > maxMembers {
			return errClassFull
		}
		return err
	})
}

func (s *server) leaveClass(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	id := r.PathValue("class")
	if !uuidPattern.MatchString(id) {
		return nil, errClassNotFound
	}
	_, err = s.db.Exec(r.Context(), `delete from public.class_members where class_id = $1::uuid and user_id = $2::uuid`,
		id, user.ID)
	return struct{}{}, err
}

type assignedExam struct {
	Code      string     `json:"code"`
	Title     string     `json:"title"`
	Mode      string     `json:"mode"`
	State     string     `json:"state"`
	OpensAt   *time.Time `json:"opensAt"`
	ClosesAt  *time.Time `json:"closesAt"`
	Running   bool       `json:"running"`
	Submitted int        `json:"submitted"` // number of attempts
	Score     *float64   `json:"score"`     // of the best attempt, null until released and graded
	MaxScore  *float64   `json:"maxScore"`
}

type joinedClass struct {
	ID    string         `json:"id"`
	Title string         `json:"title"`
	Owner string         `json:"owner"`
	Exams []assignedExam `json:"exams"`
}

func (s *server) listClasses(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.currentUser(r)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	if err := s.submitExpired(ctx, "a.learner_id = $1::uuid", user.ID); err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(ctx, `select c.id::text, c.title, u.name
		from public.class_members m join public.classes c on c.id = m.class_id join public.users u on u.id = c.owner_id
		where m.user_id = $1::uuid order by m.joined_at desc, c.id`, user.ID)
	index := map[string]int{}
	classes, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (joinedClass, error) {
		c := joinedClass{Exams: []assignedExam{}}
		err := row.Scan(&c.ID, &c.Title, &c.Owner)
		index[c.ID] = len(index)
		return c, err
	})
	if err != nil {
		return nil, err
	}
	// Private tests stay hidden, like everywhere else.
	rows, _ = s.db.Query(ctx, `
		select ce.class_id::text, e.code, e.title, e.mode, `+examStateSQL+`, e.opens_at, e.closes_at,
		       coalesce(done.running, false), coalesce(done.submitted, 0),
		       case when shown then done.score end, case when shown then done.max_score end
		from public.class_members m
		join public.class_exams ce on ce.class_id = m.class_id
		join public.exams e on e.id = ce.exam_id
		cross join lateral (select e.show_score = 'after_submit' or public.exam_finished(e.id) as shown) released
		left join lateral (
		  select bool_or(a.submitted_at is null), count(a.submitted_at), `+bestScoreSQL+`
		  from public.attempts a where a.exam_id = e.id and a.learner_id = m.user_id and a.retry_of is null
		) done (running, submitted, score, max_score) on true
		where m.user_id = $1::uuid and e.access <> 'private'
		order by ce.assigned_at desc, e.created_at desc, e.id`, user.ID)
	var classID string
	var e assignedExam
	_, err = pgx.ForEachRow(rows, []any{&classID, &e.Code, &e.Title, &e.Mode, &e.State, &e.OpensAt, &e.ClosesAt,
		&e.Running, &e.Submitted, &e.Score, &e.MaxScore}, func() error {
		if i, ok := index[classID]; ok { // the learner may have joined between the two queries
			classes[i].Exams = append(classes[i].Exams, e)
		}
		return nil
	})
	return map[string]any{"classes": classes}, err
}

// skipsJoinkey reports whether this learner may start without a joinkey: once per test assigned to one of their
// classes, like an invited person who gets one joinkey.
func skipsJoinkey(ctx context.Context, db querier, examID, userID string) (skips bool, err error) {
	err = db.QueryRow(ctx, `
		select exists (select 1 from public.class_exams ce join public.class_members m on m.class_id = ce.class_id
		               where ce.exam_id = $1::uuid and m.user_id = $2::uuid)
		   and not exists (select 1 from public.attempts
		               where exam_id = $1::uuid and learner_id = $2::uuid and retry_of is null)`, examID, userID).Scan(&skips)
	return skips, err
}
