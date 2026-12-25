package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

var (
	errInvalidTitle     = &apiError{400, "invalid_title", "Hãy nhập tên, tối đa 200 ký tự."}
	errIncomplete       = &apiError{400, "incomplete_question", "Câu hỏi chưa đủ nội dung hoặc đáp án để sử dụng."}
	errBankNotFound     = &apiError{404, "bank_not_found", "Không tìm thấy ngân hàng câu hỏi này."}
	errQuestionNotFound = &apiError{404, "question_not_found", "Không tìm thấy câu hỏi này."}
	errChapterUsed      = &apiError{409, "chapter_used", "Chương đang được dùng trong gói câu hỏi nên chưa xóa được."}
)

///////// Banks /////////

type chapter struct {
	ID    string `json:"id"`
	Title string `json:"title"`
}

type bank struct {
	ID            string    `json:"id"`
	Title         string    `json:"title"`
	QuestionCount int       `json:"questionCount"`
	Chapters      []chapter `json:"chapters"`
}

func (s *server) listBanks(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(r.Context(), `
		select b.id::text, b.title,
		       (select count(*) from public.questions q where q.bank_id = b.id and q.status <> 'archived'),
		       (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title) order by c.position), '[]')
		        from public.chapters c where c.bank_id = b.id),
		       u.name, b.owner_id = $1::uuid
		from public.banks b join public.users u on u.id = b.owner_id
		where b.owner_id = $1::uuid
		   or exists (select 1 from public.bank_shares where bank_id = b.id and user_id = $1::uuid)
		order by b.created_at, b.id`, owner.ID)
	banks, shared := []bank{}, []sharedBank{}
	var b sharedBank
	var own bool
	_, err = pgx.ForEachRow(rows, []any{&b.ID, &b.Title, &b.QuestionCount, &b.Chapters, &b.Owner, &own}, func() error {
		if own {
			banks = append(banks, b.bank)
		} else {
			shared = append(shared, b)
		}
		b.Chapters = nil // the next row must not write into this one
		return nil
	})
	return map[string]any{"banks": banks, "shared": shared}, err
}

func cleanTitle(title string) (string, error) {
	title = strings.TrimSpace(title)
	if title == "" || utf8.RuneCountInString(title) > 200 || strings.ContainsRune(title, 0) {
		return "", errInvalidTitle
	}
	return title, nil
}

func (s *server) createBank(_ http.ResponseWriter, r *http.Request) (any, error) {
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
	var id string
	err = s.db.QueryRow(r.Context(), `insert into public.banks (owner_id, title) values ($1::uuid, $2)
		returning id::text`, owner.ID, title).Scan(&id)
	return map[string]string{"id": id}, err
}

// lockBank returns the id of the bank in the path, or errBankNotFound if the Lecturer does not own it.
func lockBank(r *http.Request, tx pgx.Tx, ownerID string) (string, error) {
	id := r.PathValue("bank")
	if !uuidPattern.MatchString(id) {
		return "", errBankNotFound
	}
	err := tx.QueryRow(r.Context(), `select id::text from public.banks
		where id = $1::uuid and owner_id = $2::uuid for no key update`, id, ownerID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", errBankNotFound
	}
	return id, err
}

// updateBank saves the title and the ordered chapters. A chapter without an id is new.
// Chapters are only deleted when listed in removed, so an out-of-date page cannot drop one by accident.
func (s *server) updateBank(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct {
		Title    string
		Chapters []chapter
		Removed  []string
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if body.Title, err = cleanTitle(body.Title); err != nil {
		return nil, err
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `update public.banks set title = $2 where id = $1::uuid`, bankID, body.Title); err != nil {
			return err
		}
		var used bool
		err = tx.QueryRow(ctx, `select exists (select 1 from public.package_parts p
			join public.chapters c on c.id = p.chapter_id
			where c.bank_id = $1::uuid and c.id = any($2::text[]::uuid[]))`, bankID, body.Removed).Scan(&used)
		if err != nil {
			return err
		}
		if used {
			return errChapterUsed
		}
		_, err = tx.Exec(ctx, `delete from public.chapters where bank_id = $1::uuid and id = any($2::text[]::uuid[])`,
			bankID, body.Removed)
		if err != nil {
			return err
		}
		// Move the kept chapters out of the way, so that positions can be given again in the new order.
		_, err = tx.Exec(ctx, `
			update public.chapters c set position = m.top + n.n
			from (select max(position) as top from public.chapters where bank_id = $1::uuid) m,
			     (select id, row_number() over (order by position) as n from public.chapters where bank_id = $1::uuid) n
			where n.id = c.id`, bankID)
		if err != nil {
			return err
		}
		for _, c := range body.Chapters {
			title, err := cleanTitle(c.Title)
			if err != nil {
				return err
			}
			if c.ID == "" {
				_, err = addChapter(ctx, tx, bankID, title)
			} else {
				_, err = tx.Exec(ctx, `update public.chapters set title = $3, position =
					(select max(position) + 1 from public.chapters where bank_id = $1::uuid)
					where bank_id = $1::uuid and id = $2::uuid`, bankID, c.ID, title)
			}
			if err != nil {
				return err
			}
		}
		return nil
	})
	return struct{}{}, badReference(err)
}

func addChapter(ctx context.Context, tx pgx.Tx, bankID, title string) (id string, err error) {
	err = tx.QueryRow(ctx, `insert into public.chapters (bank_id, title, position)
		select $1::uuid, $2, coalesce(max(position), 0) + 1 from public.chapters where bank_id = $1::uuid
		returning id::text`, bankID, title).Scan(&id)
	return id, err
}

// createChapter returns the chapter with the same name if there is one.
func (s *server) createChapter(_ http.ResponseWriter, r *http.Request) (any, error) {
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
	var c chapter
	err = pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		err = tx.QueryRow(r.Context(), `select id::text, title from public.chapters
			where bank_id = $1::uuid and lower(title) = lower($2) order by position limit 1`,
			bankID, title).Scan(&c.ID, &c.Title)
		if errors.Is(err, pgx.ErrNoRows) {
			c.Title = title
			c.ID, err = addChapter(r.Context(), tx, bankID, title)
		}
		return err
	})
	return c, err
}

// badReference turns an unknown chapter, a malformed id, a value out of range or a zero character into errInvalidRequest.
func badReference(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && slices.Contains([]string{"23503", "22P02", "23514", "22003", "22021"}, pgErr.Code) {
		return errInvalidRequest
	}
	return err
}

///////// List /////////

// Versions of a question share its number. The newest one is current, even when it is archived.
// Questions are listed by number, with the questions of a group kept together.
const bankQuestionsSQL = `
with listed as (
  select q.*, coalesce(g.chapter_id, q.chapter_id) as shown_chapter_id, g.prompt as group_prompt,
         min(q.number) over (partition by coalesce(q.group_id, q.id)) as unit
  from public.questions q
  left join public.question_groups g on g.id = q.group_id
  where q.bank_id = $1::uuid
    and not exists (select 1 from public.questions n where n.number = q.number and n.created_at > q.created_at)
)`

const pageSize = 100

type listedQuestion struct {
	Number    int64   `json:"number"`
	Type      string  `json:"type"`
	Prompt    string  `json:"prompt"`
	Status    string  `json:"status"`
	Level     *int    `json:"level"`
	ChapterID *string `json:"chapterId"` // the chapter of the group for a question in a group
	GroupID   *string `json:"groupId"`
}

func (s *server) listQuestions(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	ctx, bankID, query := r.Context(), r.PathValue("bank"), r.URL.Query()
	own, err := readableBank(ctx, s.db, owner.ID, bankID)
	if err != nil {
		return nil, err
	}

	search := strings.TrimSpace(query.Get("q"))
	if !utf8.ValidString(search) || strings.ContainsRune(search, 0) {
		return nil, errInvalidRequest
	}
	offset, err := readOffset(r)
	if err != nil {
		return nil, err
	}
	rows, _ := s.db.Query(ctx, bankQuestionsSQL+`
		select number, type, prompt, status, level, shown_chapter_id::text, group_id::text, count(*) over ()
		from listed
		where ($2 = '' or number::text = ltrim($2, '#')
		       or strpos(lower(prompt), lower($2)) > 0 or strpos(lower(group_prompt), lower($2)) > 0)
		  and case $3 when '' then true when 'none' then shown_chapter_id is null else shown_chapter_id::text = $3 end
		  and case $4 when '' then true when 'none' then level is null else level::text = $4 end
		  and ($5 = '' or type = $5)
		  and case $6 when '' then status <> 'archived' else status = $6 end
		  and ($9::boolean or status <> 'archived')
		order by unit, group_position, number
		limit $7::int offset $8::bigint`, bankID, search, query.Get("chapter"), query.Get("level"),
		query.Get("type"), query.Get("status"), pageSize, offset, own)
	total, groupIDs := 0, []string{}
	questions, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (q listedQuestion, err error) {
		err = row.Scan(&q.Number, &q.Type, &q.Prompt, &q.Status, &q.Level, &q.ChapterID, &q.GroupID, &total)
		if q.GroupID != nil {
			groupIDs = append(groupIDs, *q.GroupID)
		}
		return q, err
	})
	if err != nil {
		return nil, err
	}
	rows, _ = s.db.Query(ctx, `select id::text, prompt from public.question_groups
		where id = any($1::text[]::uuid[])`, groupIDs)
	groups, err := pgx.CollectRows(rows, pgx.RowToStructByPos[group])
	return map[string]any{"questions": questions, "groups": groups, "total": total}, err
}

// updateQuestions sets the chapter, level and status of several questions. Undo sends back the old values.
func (s *server) updateQuestions(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct {
		Questions []struct {
			Number    int64
			ChapterID *string
			Level     *int
			Status    string
		}
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if len(body.Questions) > 1000 {
		return nil, errInvalidRequest
	}
	ctx := r.Context()
	err = s.begin(ctx, func(tx pgx.Tx) error {
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		for _, change := range body.Questions {
			q, err := loadQuestion(ctx, tx, owner.ID, change.Number)
			if err != nil {
				return err
			}
			if q.BankID != bankID {
				return errQuestionNotFound
			}
			if change.Status == "active" && q.Status != "active" {
				if err := q.complete(); err != nil {
					return err
				}
			}
			chapterID := change.ChapterID
			if q.Group != nil {
				chapterID = nil
				_, err = tx.Exec(ctx, `update public.question_groups set chapter_id = $2::uuid where id = $1::uuid`,
					q.Group.ID, change.ChapterID)
				if err != nil {
					return err
				}
			}
			_, err = tx.Exec(ctx, `update public.questions set chapter_id = $2::uuid, level = $3::int, status = $4
				where id = $1::uuid`, q.id, chapterID, change.Level, change.Status)
			if err != nil {
				return err
			}
		}
		return nil
	})
	return struct{}{}, badReference(err)
}

///////// Edit /////////

type questionGroup struct {
	ID        *string `json:"id"` // null in a request: make a new group
	Prompt    string  `json:"prompt"`
	ChapterID *string `json:"chapterId"`
	Level     *int    `json:"level"`
}

// questionInput is what the editor sends. The shape of content and answer depends on the type.
type questionInput struct {
	Type        string          `json:"type"`
	Prompt      string          `json:"prompt"`
	Content     json.RawMessage `json:"content"`
	Answer      json.RawMessage `json:"answer"`
	Explanation string          `json:"explanation"`
	Status      string          `json:"status"`
	Level       *int            `json:"level"`
	ChapterID   *string         `json:"chapterId"` // ignored for a question in a group
	Group       *questionGroup  `json:"group"`
}

type bankQuestion struct {
	questionInput
	Number int64  `json:"number"`
	BankID string `json:"bankId"`
	Used   bool   `json:"used"` // some version has been in an attempt

	id string
}

// check accepts drafts that are not finished, and rewrites content and answer without unknown fields.
func (q *questionInput) check() error {
	if q.Status != "draft" && q.Status != "active" {
		return errInvalidRequest
	}
	var content questionContent
	var key answerKey
	if json.Unmarshal(q.Content, &content) != nil || json.Unmarshal(q.Answer, &key) != nil {
		return errInvalidRequest
	}
	switch q.Type {
	case "multiple_choice":
		if !validOptions(content.Options, 2) || !content.Multiple && len(key.Correct) > 1 {
			return errInvalidRequest
		}
		slices.Sort(key.Correct)
		key.Correct = append([]string{}, slices.Compact(key.Correct)...) // never null
		for _, id := range key.Correct {
			if !hasOption(content.Options, id) {
				return errInvalidRequest
			}
		}
		q.Content, _ = json.Marshal(map[string]any{
			"options": content.Options, "multiple": content.Multiple, "fixedOrder": content.FixedOrder})
		q.Answer, _ = json.Marshal(map[string]any{"correct": key.Correct})
	case "true_false":
		if !validOptions(content.Statements, 1) {
			return errInvalidRequest
		}
		if key.Statements == nil {
			key.Statements = map[string]bool{}
		}
		for id := range key.Statements {
			if !hasOption(content.Statements, id) {
				return errInvalidRequest
			}
		}
		q.Content, _ = json.Marshal(map[string]any{
			"statements": content.Statements, "fixedOrder": content.FixedOrder})
		q.Answer, _ = json.Marshal(map[string]any{"statements": key.Statements})
	case "numeric":
		key.Value = cleanNumber(key.Value)
		if content.Exact && content.Decimals == nil ||
			content.Decimals != nil && (*content.Decimals < 0 || *content.Decimals > 6) ||
			key.Value != "" && !numberPattern.MatchString(key.Value) {
			return errInvalidRequest
		}
		q.Content, _ = json.Marshal(map[string]any{"exact": content.Exact, "decimals": content.Decimals})
		q.Answer, _ = json.Marshal(map[string]any{"value": key.Value})
	case "fill_blank":
		blanks, accepted := []string{}, map[string][]string{}
		for _, mark := range blankMark.FindAllStringSubmatch(q.Prompt, -1) {
			if !slices.Contains(blanks, mark[1]) {
				blanks = append(blanks, mark[1])
				accepted[mark[1]] = []string{}
			}
		}
		for id, texts := range key.Blanks {
			if _, ok := accepted[id]; !ok {
				continue // its mark was deleted from the prompt
			}
			for _, text := range texts {
				if utf8.RuneCountInString(text) > maxBlankLength {
					return errInvalidRequest
				}
				if text = strings.TrimSpace(text); text != "" {
					accepted[id] = append(accepted[id], text)
				}
			}
			if len(accepted[id]) > 20 {
				return errInvalidRequest
			}
		}
		q.Content, _ = json.Marshal(map[string]any{"blanks": blanks, "caseSensitive": content.CaseSensitive})
		q.Answer, _ = json.Marshal(map[string]any{"blanks": accepted})
	case "matching":
		if !validOptions(content.Left, 2) || !validOptions(content.Right, 2) {
			return errInvalidRequest
		}
		if key.Pairs == nil {
			key.Pairs = map[string]string{}
		}
		for left, right := range key.Pairs {
			if !hasOption(content.Left, left) || !hasOption(content.Right, right) {
				return errInvalidRequest
			}
		}
		sortByID(content.Right)
		q.Content, _ = json.Marshal(map[string]any{"left": content.Left, "right": content.Right})
		q.Answer, _ = json.Marshal(map[string]any{"pairs": key.Pairs})
	case "ordering":
		if !validOptions(content.Items, 2) || len(key.Order) != len(content.Items) {
			return errInvalidRequest
		}
		for _, item := range content.Items {
			if !slices.Contains(key.Order, item.ID) {
				return errInvalidRequest
			}
		}
		sortByID(content.Items)
		q.Content, _ = json.Marshal(map[string]any{"items": content.Items})
		q.Answer, _ = json.Marshal(map[string]any{"order": key.Order})
	case "essay":
		q.Content, q.Answer = json.RawMessage(`{}`), json.RawMessage(`{}`)
	default:
		return errInvalidRequest
	}
	if q.Status == "active" {
		return q.complete()
	}
	return nil
}

const maxBlankLength = 100

var blankMark = regexp.MustCompile(`\[\[([1-9]|10)\]\]`)

// sortByID puts items in the random order of their ids, because the editor sends them in the right order
// and a test that does not shuffle shows them as they are stored.
func sortByID(items []option) {
	slices.SortFunc(items, func(a, b option) int { return strings.Compare(a.ID, b.ID) })
}

func validOptions(options []option, least int) bool {
	ids := map[string]bool{}
	for _, o := range options {
		if o.ID == "" || len(o.ID) > 40 || ids[o.ID] {
			return false
		}
		ids[o.ID] = true
	}
	return len(options) >= least && len(options) <= 10
}

func hasOption(options []option, id string) bool {
	return slices.ContainsFunc(options, func(o option) bool { return o.ID == id })
}

// complete reports whether a question can be put in a test. Formulas are only checked in the browser.
func (q *questionInput) complete() error {
	blank := func(text string) bool { return strings.TrimSpace(text) == "" }
	if blank(q.Prompt) || q.Group != nil && blank(q.Group.Prompt) {
		return errIncomplete
	}
	var content questionContent
	var key answerKey
	if err := errors.Join(json.Unmarshal(q.Content, &content), json.Unmarshal(q.Answer, &key)); err != nil {
		return err
	}
	if slices.ContainsFunc(slices.Concat(content.Options, content.Statements, content.Left, content.Right, content.Items), func(o option) bool { return blank(o.Text) }) {
		return errIncomplete
	}
	hasKey := map[string]bool{
		"multiple_choice": len(key.Correct) > 0,
		"true_false":      len(key.Statements) > 0 && len(key.Statements) == len(content.Statements),
		"numeric":         key.Value != "",
		"matching":        len(key.Pairs) > 0 && len(key.Pairs) == len(content.Left),
		"ordering":        len(key.Order) > 0,
		"essay":           true, // the Lecturer scores it
		"fill_blank": len(content.Blanks) > 0 && !slices.ContainsFunc(content.Blanks, func(id string) bool {
			return len(key.Blanks[id]) == 0
		}),
	}
	if !hasKey[q.Type] {
		return errIncomplete
	}
	return nil
}

func readQuestion(r *http.Request) (q questionInput, err error) {
	raw, err := io.ReadAll(r.Body)
	if err != nil || bytes.Contains(raw, []byte(`\u0000`)) || json.Unmarshal(raw, &q) != nil {
		return q, errInvalidRequest // Postgres cannot store the zero character
	}
	return q, q.check()
}

// loadQuestion locks the current version of a question, and its group.
func loadQuestion(ctx context.Context, tx pgx.Tx, ownerID string, number int64) (*bankQuestion, error) {
	q := bankQuestion{Number: number}
	var groupID *string
	err := tx.QueryRow(ctx, `
		select q.id::text, q.bank_id::text, q.type, q.prompt, q.content, q.status, q.level, q.chapter_id::text,
		       q.group_id::text, k.answer, k.explanation,
		       exists (select 1 from public.attempt_questions aq join public.questions v on v.id = aq.question_id
		               where v.number = q.number)
		from public.questions q
		join public.banks b on b.id = q.bank_id
		join public.question_keys k on k.question_id = q.id
		where q.number = $1 and b.owner_id = $2::uuid
		order by q.created_at desc limit 1
		for update of q`, number, ownerID).Scan(&q.id, &q.BankID, &q.Type, &q.Prompt, &q.Content, &q.Status,
		&q.Level, &q.ChapterID, &groupID, &q.Answer, &q.Explanation, &q.Used)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errQuestionNotFound
	}
	if err != nil || groupID == nil {
		return &q, err
	}
	q.Group = &questionGroup{ID: groupID}
	err = tx.QueryRow(ctx, `select prompt, chapter_id::text, level from public.question_groups
		where id = $1::uuid for update`, groupID).Scan(&q.Group.Prompt, &q.Group.ChapterID, &q.Group.Level)
	q.ChapterID = q.Group.ChapterID
	return &q, err
}

func questionNumber(r *http.Request) (int64, error) {
	number, err := strconv.ParseInt(r.PathValue("number"), 10, 64)
	if err != nil {
		return 0, errQuestionNotFound
	}
	return number, nil
}

type sibling struct {
	Number int64  `json:"number"`
	Status string `json:"status"`
}

func (s *server) getQuestion(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	number, err := questionNumber(r)
	if err != nil {
		return nil, err
	}
	var response struct {
		*bankQuestion
		Siblings []sibling `json:"siblings"` // the questions of the group, in order
		Previous *int64    `json:"previous"`
		Next     *int64    `json:"next"`
		Position *int      `json:"position"` // null for an archived question
		Total    int       `json:"total"`
		Shared   bool      `json:"shared"` // of another Lecturer, so read only
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		ownerID, err := questionOwner(ctx, tx, owner.ID, number)
		if err != nil {
			return err
		}
		response.bankQuestion, err = loadQuestion(ctx, tx, ownerID, number)
		if err != nil {
			return err
		}
		response.Shared = ownerID != owner.ID
		if response.Shared && response.Status == "archived" {
			return errQuestionNotFound
		}
		err = tx.QueryRow(ctx, bankQuestionsSQL+`, ordered as (
			  select number, lag(number) over w as previous, lead(number) over w as next,
			         row_number() over w as position
			  from listed where status <> 'archived' window w as (order by unit, group_position, number)
			)
			select o.previous, o.next, o.position, (select count(*) from ordered)
			from (select 1) one left join ordered o on o.number = $2`, response.BankID, number).Scan(
			&response.Previous, &response.Next, &response.Position, &response.Total)
		if err != nil {
			return err
		}
		response.Siblings = []sibling{}
		if response.Group == nil {
			return nil
		}
		rows, _ := tx.Query(ctx, bankQuestionsSQL+` select number, status from listed
			where group_id = $2::uuid and status <> 'archived' order by group_position, number`,
			response.BankID, response.Group.ID)
		response.Siblings, err = pgx.CollectRows(rows, pgx.RowToStructByPos[sibling])
		return err
	})
	return response, err
}

type savedQuestion struct {
	Number     int64   `json:"number"`
	GroupID    *string `json:"groupId"`
	NewVersion bool    `json:"newVersion"` // the question was used, so submitted attempts keep the old text
	Regraded   int     `json:"regraded"`   // submitted attempts scored again with the new answer
}

func (s *server) createQuestion(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	q, err := readQuestion(r)
	if err != nil {
		return nil, err
	}
	var saved savedQuestion
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		if q.Group != nil {
			q.ChapterID = nil
			if saved.GroupID, err = saveGroup(ctx, tx, bankID, *q.Group); err != nil {
				return err
			}
		}
		var id string
		err = tx.QueryRow(ctx, `
			insert into public.questions
			  (bank_id, group_id, group_position, chapter_id, level, type, prompt, content, status)
			select $1::uuid, $2::uuid, case when $2::uuid is not null then
			         (select coalesce(max(group_position), 0) + 1 from public.questions where group_id = $2::uuid) end,
			       $3::uuid, $4::int, $5, $6, $7::jsonb, $8
			returning id::text, number`, bankID, saved.GroupID, q.ChapterID, q.Level, q.Type, q.Prompt,
			string(q.Content), q.Status).Scan(&id, &saved.Number)
		if err != nil {
			return err
		}
		return insertKey(ctx, tx, id, q)
	})
	return saved, badReference(err)
}

func insertKey(ctx context.Context, tx pgx.Tx, id string, q questionInput) error {
	_, err := tx.Exec(ctx, `insert into public.question_keys (question_id, answer, explanation)
		values ($1::uuid, $2::jsonb, $3)`, id, string(q.Answer), q.Explanation)
	return err
}

// saveGroup creates or updates the shared part and returns its id, which changes
// when learners have already seen the old text.
func saveGroup(ctx context.Context, tx pgx.Tx, bankID string, g questionGroup) (*string, error) {
	insert := func() (*string, error) {
		var id string
		err := tx.QueryRow(ctx, `insert into public.question_groups (bank_id, prompt, chapter_id, level)
			values ($1::uuid, $2, $3::uuid, $4::int) returning id::text`,
			bankID, g.Prompt, g.ChapterID, g.Level).Scan(&id)
		return &id, err
	}
	if g.ID == nil {
		return insert()
	}
	var prompt string
	err := tx.QueryRow(ctx, `select prompt from public.question_groups
		where id = $1::uuid and bank_id = $2::uuid for update`, g.ID, bankID).Scan(&prompt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errInvalidRequest
	}
	if err != nil {
		return nil, err
	}
	// A separate statement, so that it sees attempts committed while waiting for the lock.
	var used, active bool
	err = tx.QueryRow(ctx, `select
		exists (select 1 from public.attempt_questions where group_id = $1::uuid),
		exists (select 1 from public.questions where group_id = $1::uuid and status = 'active')`,
		g.ID).Scan(&used, &active)
	if err != nil {
		return nil, err
	}
	if active && strings.TrimSpace(g.Prompt) == "" {
		return nil, errIncomplete
	}
	if !used || prompt == g.Prompt {
		_, err = tx.Exec(ctx, `update public.question_groups set prompt = $2, chapter_id = $3::uuid, level = $4::int
			where id = $1::uuid`, g.ID, g.Prompt, g.ChapterID, g.Level)
		return g.ID, err
	}
	id, err := insert()
	if err != nil {
		return nil, err
	}
	_, err = tx.Exec(ctx, `update public.questions q set group_id = $2::uuid where group_id = $1::uuid
		and not exists (select 1 from public.questions n where n.number = q.number and n.created_at > q.created_at)`,
		g.ID, id)
	return id, err
}

func (s *server) updateQuestion(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	number, err := questionNumber(r)
	if err != nil {
		return nil, err
	}
	q, err := readQuestion(r)
	if err != nil {
		return nil, err
	}
	saved := savedQuestion{Number: number}
	ctx := r.Context()
	err = s.begin(ctx, func(tx pgx.Tx) error {
		old, err := loadQuestion(ctx, tx, owner.ID, number)
		if err != nil {
			return err
		}
		if (q.Group == nil) != (old.Group == nil) {
			return errInvalidRequest // moving a question into or out of a group is not supported
		}
		if q.Group != nil {
			q.ChapterID, q.Group.ID = nil, old.Group.ID
			if saved.GroupID, err = saveGroup(ctx, tx, old.BankID, *q.Group); err != nil {
				return err
			}
		}

		var changed, used, newAnswer bool
		err = tx.QueryRow(ctx, `
			select (q.type, q.prompt, q.content) is distinct from ($2, $3, $4::jsonb), k.answer <> $5::jsonb,
			       exists (select 1 from public.attempt_questions where question_id = q.id)
			from public.questions q join public.question_keys k on k.question_id = q.id where q.id = $1::uuid`,
			old.id, q.Type, q.Prompt, string(q.Content), string(q.Answer)).Scan(&changed, &newAnswer, &used)
		if err != nil {
			return err
		}
		if changed && used {
			saved.NewVersion = true
			if _, err := tx.Exec(ctx, `update public.questions set status = 'archived' where id = $1::uuid`, old.id); err != nil {
				return err
			}
			var id string
			err = tx.QueryRow(ctx, `
				insert into public.questions (bank_id, number, group_id, group_position, chapter_id, level,
				  type, prompt, content, status, created_at)
				select bank_id, number, group_id, group_position, $2::uuid, $3::int, $4, $5, $6::jsonb, $7, clock_timestamp()
				from public.questions where id = $1::uuid returning id::text`,
				old.id, q.ChapterID, q.Level, q.Type, q.Prompt, string(q.Content), q.Status).Scan(&id)
			if err != nil {
				return err
			}
			return insertKey(ctx, tx, id, q)
		}
		if used { // running attempts need a full answer key to be scored
			if err := q.complete(); err != nil {
				return err
			}
		}

		_, err = tx.Exec(ctx, `
			update public.questions set chapter_id = $2::uuid, level = $3::int, type = $4, prompt = $5,
			  content = $6::jsonb, status = $7 where id = $1::uuid`,
			old.id, q.ChapterID, q.Level, q.Type, q.Prompt, string(q.Content), q.Status)
		if err != nil {
			return err
		}
		_, err = tx.Exec(ctx, `update public.question_keys set answer = $2::jsonb, explanation = $3
			where question_id = $1::uuid`, old.id, string(q.Answer), q.Explanation)
		if err != nil || !used || !newAnswer {
			return err
		}
		saved.Regraded, err = regrade(ctx, tx, old.id)
		return err
	})
	return saved, badReference(err)
}

// regrade scores a question again in every submitted attempt after its answer key changed.
func regrade(ctx context.Context, tx pgx.Tx, questionID string) (int, error) {
	// Lock running attempts too: one being submitted now has read the old key, so wait until it is stored.
	_, err := tx.Exec(ctx, `select 1 from public.attempts where id in
		(select attempt_id from public.attempt_questions where question_id = $1::uuid) order by id for update`, questionID)
	if err != nil {
		return 0, err
	}
	type scored struct {
		AttemptID string  `json:"attempt_id"`
		Score     float64 `json:"score"`
	}
	rows, _ := tx.Query(ctx, `
		select aq.attempt_id::text, q.type, q.content, k.answer, aq.answer, aq.points::float8, aq.penalty::float8, aq.thpt_scale,
		       `+speedSQL+`
		from public.attempt_questions aq
		join public.attempts a on a.id = aq.attempt_id
		join public.questions q on q.id = aq.question_id
		join public.question_keys k on k.question_id = q.id
		where aq.question_id = $1::uuid and a.submitted_at is not null and q.type <> 'essay'`, questionID)
	scores, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (result scored, err error) {
		var q answeredQuestion
		var speed float64
		err = row.Scan(&result.AttemptID, &q.kind, &q.content, &q.key, &q.answer, &q.points, &q.penalty, &q.thptScale, &speed)
		if err != nil {
			return result, err
		}
		result.Score, err = q.score()
		result.Score *= speed
		return result, err
	})
	if err != nil || len(scores) == 0 {
		return 0, err
	}
	scoresJSON, err := json.Marshal(scores)
	if err != nil {
		return 0, err
	}
	_, err = tx.Exec(ctx, `update public.attempt_questions aq set score = s.score
		from jsonb_to_recordset($2::jsonb) as s (attempt_id uuid, score numeric)
		where aq.attempt_id = s.attempt_id and aq.question_id = $1::uuid`, questionID, string(scoresJSON))
	if err != nil {
		return 0, err
	}
	rows, _ = tx.Query(ctx, `
		select a.id::text, sum(aq.score)::float8, sum(aq.points)::float8, a.max_score::float8
		from public.attempts a join public.attempt_questions aq on aq.attempt_id = a.id
		where a.id in (select attempt_id from public.attempt_questions where question_id = $1::uuid)
		  and a.submitted_at is not null
		group by a.id having count(*) = count(aq.score) -- others wait for an essay to be scored`, questionID)
	totals, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (total scored, err error) {
		var earned, possible, maxScore float64
		err = row.Scan(&total.AttemptID, &earned, &possible, &maxScore)
		total.Score = totalScore(earned, possible, maxScore)
		return total, err
	})
	if err != nil {
		return 0, err
	}
	totalsJSON, err := json.Marshal(totals)
	if err != nil {
		return 0, err
	}
	_, err = tx.Exec(ctx, `update public.attempts a set score = s.score
		from jsonb_to_recordset($1::jsonb) as s (attempt_id uuid, score numeric)
		where a.id = s.attempt_id`, string(totalsJSON))
	return len(scores), err
}

// deleteQuestion deletes a question nobody has seen, and archives any other.
func (s *server) deleteQuestion(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	number, err := questionNumber(r)
	if err != nil {
		return nil, err
	}
	var archived bool
	ctx := r.Context()
	err = s.begin(ctx, func(tx pgx.Tx) error {
		q, err := loadQuestion(ctx, tx, owner.ID, number)
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `select exists (select 1 from public.attempt_questions aq
			join public.questions v on v.id = aq.question_id where v.number = $1)`, number).Scan(&archived)
		if err != nil {
			return err
		}
		if archived {
			_, err = tx.Exec(ctx, `update public.questions set status = 'archived' where id = $1::uuid`, q.id)
			return err
		}
		if _, err := tx.Exec(ctx, `delete from public.questions where number = $1`, number); err != nil || q.Group == nil {
			return err
		}
		_, err = tx.Exec(ctx, `delete from public.question_groups g where id = $1::uuid
			and not exists (select 1 from public.questions where group_id = g.id)
			and not exists (select 1 from public.attempt_questions where group_id = g.id)`, q.Group.ID)
		return err
	})
	return map[string]bool{"archived": archived}, err
}
