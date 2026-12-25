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
	"strings"

	"github.com/jackc/pgx/v5"
)

const (
	maxImportBytes     = 4 << 20
	maxImportQuestions = 500
)

var errTooManyQuestions = &apiError{400, "too_many_questions", "Mỗi lần chỉ nhập được tối đa 500 câu và 4 MB nội dung."}

// importBlock is one question, or a group with all its questions.
type importBlock struct {
	Chapter   string  // title, "" for none
	Level     *int    // of the group
	Group     *string // shared part, null for a single question
	Questions []struct {
		questionInput
		AllowDuplicate bool
	}
}

type importedQuestion struct {
	Error     *string `json:"error"`
	Duplicate *int64  `json:"duplicate"` // number in the bank, or 0 for an earlier question of the same request
}

type importResult struct {
	Questions   []importedQuestion `json:"questions"` // one for each question, in the order sent
	NewChapters []string           `json:"newChapters"`
	Imported    bool               `json:"imported"`
}

var (
	imagePattern     = regexp.MustCompile(`!\[[^\]]*\]\(([^)]*)\)`)
	imagePathPattern = regexp.MustCompile(`/images/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})`)
)

// importQuestions checks the questions, and writes all of them or none. Nothing is written for a dry run,
// or when a question has an error or is an unexpected duplicate: sending the same request twice is safe.
func (s *server) importQuestions(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	raw, err := io.ReadAll(r.Body)
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return nil, errTooManyQuestions
	}
	var body struct {
		DryRun bool
		Status string
		Blocks []importBlock
	}
	if err != nil || bytes.Contains(raw, []byte(`\u0000`)) || json.Unmarshal(raw, &body) != nil {
		return nil, errInvalidRequest
	}
	count, badLevel := 0, func(level *int) bool { return level != nil && (*level < 1 || *level > 5) }
	for i, block := range body.Blocks {
		count += len(block.Questions)
		for _, q := range block.Questions {
			if badLevel(q.Level) {
				return nil, errInvalidRequest
			}
		}
		if len(block.Questions) == 0 || block.Group == nil && len(block.Questions) > 1 || badLevel(block.Level) {
			return nil, errInvalidRequest
		}
		if block.Chapter != "" {
			if body.Blocks[i].Chapter, err = cleanTitle(block.Chapter); err != nil {
				return nil, err
			}
		}
	}
	if count == 0 {
		return nil, errInvalidRequest
	}
	if count > maxImportQuestions {
		return nil, errTooManyQuestions
	}

	var result importResult
	ctx := r.Context()
	err = s.begin(ctx, func(tx pgx.Tx) error {
		result = importResult{Questions: []importedQuestion{}, NewChapters: []string{}}
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		known, err := bankKeys(ctx, tx, bankID)
		if err != nil {
			return err
		}
		ownImages := map[string]bool{}
		if !body.DryRun { // the pictures are uploaded after the dry run
			if ownImages, err = imagesOf(ctx, tx, owner.ID, raw); err != nil {
				return err
			}
		}
		ready := !body.DryRun
		for i := range body.Blocks {
			block := &body.Blocks[i]
			shared := ""
			if block.Group != nil {
				shared = *block.Group
			}
			for j := range block.Questions {
				q := &block.Questions[j]
				q.Status, q.Group = body.Status, nil
				if block.Group != nil {
					q.Group = &questionGroup{Prompt: shared}
				}
				var row importedQuestion
				err := q.check()
				if err == nil && !body.DryRun {
					err = checkImages(ownImages, shared, q.Prompt, string(q.Content), q.Explanation)
				}
				var shown *apiError
				if errors.As(err, &shown) {
					row.Error = &shown.Message
				} else if err != nil {
					return err
				} else {
					key := questionKey(shared, q.Type, q.Prompt, q.Content)
					if number, ok := known[key]; ok {
						row.Duplicate = &number
					} else {
						known[key] = 0
					}
				}
				if row.Error != nil || row.Duplicate != nil && !q.AllowDuplicate {
					ready = false
				}
				result.Questions = append(result.Questions, row)
			}
		}

		chapterIDs, err := chaptersByTitle(ctx, tx, bankID)
		if err != nil {
			return err
		}
		for _, block := range body.Blocks {
			title := strings.ToLower(block.Chapter)
			if _, ok := chapterIDs[title]; ok || title == "" {
				continue
			}
			result.NewChapters = append(result.NewChapters, block.Chapter)
			chapterIDs[title] = ""
			if ready {
				if chapterIDs[title], err = addChapter(ctx, tx, bankID, block.Chapter); err != nil {
					return err
				}
			}
		}
		if !ready {
			return nil
		}
		result.Imported = true
		return insertBlocks(ctx, tx, bankID, body.Blocks, chapterIDs)
	})
	return result, badReference(err)
}

// questionKey is the same for questions that differ only in pictures, spaces around the text or the answer.
func questionKey(shared, kind, prompt string, content json.RawMessage) string {
	var c questionContent
	json.Unmarshal(content, &c) // a type without choices leaves c empty
	parts := []string{shared, kind, prompt}
	for _, choice := range slices.Concat(c.Options, c.Statements, c.Left, c.Right, c.Items) {
		parts = append(parts, choice.Text)
	}
	for i, text := range parts {
		parts[i] = strings.TrimSpace(imagePattern.ReplaceAllString(text, "![]"))
	}
	return strings.Join(parts, "\x00")
}

// shortcut: reads every question of the bank, compare in SQL when banks reach tens of thousands of questions.
func bankKeys(ctx context.Context, tx pgx.Tx, bankID string) (map[string]int64, error) {
	rows, _ := tx.Query(ctx, bankQuestionsSQL+`
		select number, coalesce(group_prompt, ''), type, prompt, content from listed where status <> 'archived'
		order by number desc`, bankID)
	keys := map[string]int64{}
	var number int64
	var shared, kind, prompt string
	var content json.RawMessage
	_, err := pgx.ForEachRow(rows, []any{&number, &shared, &kind, &prompt, &content}, func() error {
		keys[questionKey(shared, kind, prompt, content)] = number
		return nil
	})
	return keys, err
}

func chaptersByTitle(ctx context.Context, tx pgx.Tx, bankID string) (map[string]string, error) {
	rows, _ := tx.Query(ctx, `select id::text, title from public.chapters where bank_id = $1::uuid
		order by position desc`, bankID)
	ids := map[string]string{}
	var id, title string
	_, err := pgx.ForEachRow(rows, []any{&id, &title}, func() error {
		ids[strings.ToLower(title)] = id
		return nil
	})
	return ids, err
}

// imagesOf returns which of the pictures named in the request belong to the Lecturer.
func imagesOf(ctx context.Context, tx pgx.Tx, ownerID string, raw []byte) (map[string]bool, error) {
	ids := []string{}
	for _, match := range imagePathPattern.FindAllSubmatch(raw, -1) {
		ids = append(ids, string(match[1]))
	}
	rows, _ := tx.Query(ctx, `select id::text from public.images
		where owner_id = $1::uuid and id = any($2::text[]::uuid[])`, ownerID, ids)
	own := map[string]bool{}
	var id string
	_, err := pgx.ForEachRow(rows, []any{&id}, func() error {
		own[id] = true
		return nil
	})
	return own, err
}

var errForeignImage = &apiError{400, "invalid_image", "Câu này dùng ảnh chưa được tải lên."}

func checkImages(own map[string]bool, texts ...string) error {
	for _, text := range texts {
		for _, image := range imagePattern.FindAllStringSubmatch(text, -1) {
			if path := imagePathPattern.FindStringSubmatch(image[1]); path == nil || path[0] != image[1] || !own[path[1]] {
				return errForeignImage
			}
		}
	}
	return nil
}

// insertBlocks writes everything in three statements, however many questions there are.
func insertBlocks(ctx context.Context, tx pgx.Tx, bankID string, blocks []importBlock, chapterIDs map[string]string) error {
	type groupRow struct {
		ID        string  `json:"id"`
		Prompt    string  `json:"prompt"`
		ChapterID *string `json:"chapter_id"`
		Level     *int    `json:"level"`
	}
	type questionRow struct {
		ID            string          `json:"id"`
		GroupID       *string         `json:"group_id"`
		GroupPosition *int            `json:"group_position"`
		ChapterID     *string         `json:"chapter_id"`
		Level         *int            `json:"level"`
		Type          string          `json:"type"`
		Prompt        string          `json:"prompt"`
		Content       json.RawMessage `json:"content"`
		Status        string          `json:"status"`
		Answer        json.RawMessage `json:"answer"`
		Explanation   string          `json:"explanation"`
	}
	rows, _ := tx.Query(ctx, `select gen_random_uuid()::text from generate_series(1, $1::int)`,
		len(blocks)+maxImportQuestions)
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		return err
	}
	newID := func() string {
		id := ids[0]
		ids = ids[1:]
		return id
	}
	groups, questions := []groupRow{}, []questionRow{}
	for _, block := range blocks {
		var chapterID, groupID *string
		if block.Chapter != "" {
			chapterID = new(chapterIDs[strings.ToLower(block.Chapter)])
		}
		if block.Group != nil {
			groupID = new(newID())
			groups = append(groups, groupRow{*groupID, *block.Group, chapterID, block.Level})
			chapterID = nil
		}
		for i, q := range block.Questions {
			var position *int
			if groupID != nil {
				position = new(i + 1)
			}
			questions = append(questions, questionRow{newID(), groupID, position, chapterID, q.Level,
				q.Type, q.Prompt, q.Content, q.Status, q.Answer, q.Explanation})
		}
	}
	groupsJSON, err := json.Marshal(groups)
	if err != nil {
		return err
	}
	questionsJSON, err := json.Marshal(questions)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `insert into public.question_groups (id, bank_id, prompt, chapter_id, level)
		select id, $1::uuid, prompt, chapter_id, level
		from jsonb_to_recordset($2::jsonb) as g (id uuid, prompt text, chapter_id uuid, level int)`,
		bankID, string(groupsJSON))
	if err != nil {
		return err
	}
	// Numbers are given in the order of the file.
	_, err = tx.Exec(ctx, `
		insert into public.questions
		  (id, bank_id, group_id, group_position, chapter_id, level, type, prompt, content, status)
		select (q->>'id')::uuid, $1::uuid, (q->>'group_id')::uuid, (q->>'group_position')::int,
		       (q->>'chapter_id')::uuid, (q->>'level')::int, q->>'type', q->>'prompt', q->'content', q->>'status'
		from jsonb_array_elements($2::jsonb) with ordinality as e (q, n) order by n`, bankID, string(questionsJSON))
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `insert into public.question_keys (question_id, answer, explanation)
		select id, answer, explanation
		from jsonb_to_recordset($1::jsonb) as k (id uuid, answer jsonb, explanation text)`, string(questionsJSON))
	return err
}
