package main

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

var (
	errPersonNotFound = &apiError{404, "person_not_found", "Không có giáo viên nào dùng tên đăng nhập hoặc email này."}
	errOwnBank        = &apiError{400, "own_bank", "Đây là tài khoản của chính bạn."}
)

type sharedBank struct {
	bank
	Owner string `json:"owner"`
}

// readableBank tells whether the user owns the bank. It returns errBankNotFound if it is not even shared with them.
func readableBank(ctx context.Context, db querier, userID, bankID string) (own bool, err error) {
	if !uuidPattern.MatchString(bankID) {
		return false, errBankNotFound
	}
	err = db.QueryRow(ctx, `select b.owner_id = $2::uuid from public.banks b
		where b.id = $1::uuid and (b.owner_id = $2::uuid
		  or exists (select 1 from public.bank_shares where bank_id = b.id and user_id = $2::uuid))`,
		bankID, userID).Scan(&own)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errBankNotFound
	}
	return own, err
}

// questionOwner returns who owns a question the user may read: the user, or somebody who shares its bank with them.
func questionOwner(ctx context.Context, db querier, userID string, number int64) (ownerID string, err error) {
	err = db.QueryRow(ctx, `select b.owner_id::text from public.banks b
		where b.id = (select bank_id from public.questions where number = $1 limit 1) and (b.owner_id = $2::uuid
		  or exists (select 1 from public.bank_shares where bank_id = b.id and user_id = $2::uuid))`,
		number, userID).Scan(&ownerID)
	if errors.Is(err, pgx.ErrNoRows) {
		err = errQuestionNotFound
	}
	return ownerID, err
}

type bankReader struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Account string `json:"account"` // the username, or the email of an account without one
}

func (s *server) listShares(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var people []bankReader
	err = pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		rows, _ := tx.Query(r.Context(), `select u.id::text, u.name, coalesce(u.username, u.email, '')
			from public.bank_shares s join public.users u on u.id = s.user_id
			where s.bank_id = $1::uuid order by s.created_at, u.id`, bankID)
		people, err = pgx.CollectRows(rows, pgx.RowToStructByPos[bankReader])
		return err
	})
	return map[string]any{"people": people}, err
}

func (s *server) shareBank(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Account string }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	account := strings.ToLower(strings.TrimSpace(body.Account))
	if account == "" || strings.ContainsRune(account, 0) {
		return nil, errPersonNotFound
	}
	ctx := r.Context()
	// The answer tells whether an account exists, so nobody may ask it about a long list of addresses.
	if err := s.try(ctx, "share:"+owner.ID, 50, 24*time.Hour); err != nil {
		return nil, err
	}
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		// One address may belong to a Google account and to a username. Emails here are always confirmed.
		rows, _ := tx.Query(ctx, `select id::text from public.users
			where role = 'lecturer' and (username = $1 or lower(email) = $1)`, account)
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		if len(ids) == 0 {
			return errPersonNotFound
		}
		if len(ids) == 1 && ids[0] == owner.ID {
			return errOwnBank
		}
		_, err = tx.Exec(ctx, `insert into public.bank_shares (bank_id, user_id)
			select $1::uuid, id from unnest($2::text[]::uuid[]) as id where id <> $3::uuid
			on conflict do nothing`, bankID, ids, owner.ID)
		return err
	})
	return struct{}{}, err
}

// unshareBank is for the owner, and for the person themselves to leave the bank.
func (s *server) unshareBank(_ http.ResponseWriter, r *http.Request) (any, error) {
	user, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	bankID, personID := r.PathValue("bank"), r.PathValue("person")
	if personID == "me" {
		personID = user.ID
	}
	if !uuidPattern.MatchString(bankID) || !uuidPattern.MatchString(personID) {
		return nil, errBankNotFound
	}
	tag, err := s.db.Exec(r.Context(), `delete from public.bank_shares s using public.banks b
		where b.id = s.bank_id and s.bank_id = $1::uuid and s.user_id = $2::uuid
		  and (s.user_id = $3::uuid or b.owner_id = $3::uuid)`, bankID, personID, user.ID)
	if err == nil && tag.RowsAffected() == 0 {
		err = errBankNotFound
	}
	return struct{}{}, err
}

type copiedQuestions struct {
	Copied  int `json:"copied"`
	Skipped int `json:"skipped"` // already in the target bank
}

// copyQuestions copies questions of a bank the Lecturer can read into the bank in the path, which they own.
// A question in a group brings the whole group. The copies no longer depend on the originals.
func (s *server) copyQuestions(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct {
		From    string
		Numbers []int64
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if len(body.Numbers) == 0 {
		return nil, errInvalidRequest
	}
	var result copiedQuestions
	ctx := r.Context()
	err = s.begin(ctx, func(tx pgx.Tx) error {
		result = copiedQuestions{}
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		if _, err := readableBank(ctx, tx, owner.ID, body.From); err != nil {
			return err
		}
		known, err := bankKeys(ctx, tx, bankID)
		if err != nil {
			return err
		}
		rows, _ := tx.Query(ctx, bankQuestionsSQL+`
			select l.type, l.prompt, l.content, l.status, l.level, k.answer, k.explanation,
			       l.group_id::text, l.group_prompt, g.level, coalesce(c.title, '')
			from listed l
			join public.question_keys k on k.question_id = l.id
			left join public.question_groups g on g.id = l.group_id
			left join public.chapters c on c.id = l.shown_chapter_id
			where l.status <> 'archived' and (l.number = any($2::bigint[])
			  or l.group_id in (select group_id from listed where number = any($2::bigint[]) and status <> 'archived'))
			order by l.unit, l.group_position, l.number`, body.From, body.Numbers)
		var blocks []importBlock
		var isNew []bool // for each block: some question of it is not in the bank yet
		var q questionInput
		var groupID, shared *string
		var groupLevel *int
		var chapter, lastGroup string
		_, err = pgx.ForEachRow(rows, []any{&q.Type, &q.Prompt, &q.Content, &q.Status, &q.Level, &q.Answer, &q.Explanation,
			&groupID, &shared, &groupLevel, &chapter}, func() error {
			if groupID == nil || *groupID != lastGroup {
				blocks, isNew = append(blocks, importBlock{Chapter: chapter, Level: groupLevel, Group: shared}), append(isNew, false)
			}
			text := ""
			lastGroup = ""
			if groupID != nil {
				lastGroup, text = *groupID, *shared
			}
			last := len(blocks) - 1
			if _, ok := known[questionKey(text, q.Type, q.Prompt, q.Content)]; !ok {
				isNew[last] = true
			}
			copied := q
			copied.Content, copied.Answer = append(json.RawMessage{}, q.Content...), append(json.RawMessage{}, q.Answer...)
			blocks[last].Questions = append(blocks[last].Questions, struct {
				questionInput
				AllowDuplicate bool
			}{questionInput: copied})
			return nil
		})
		if err != nil {
			return err
		}
		if len(blocks) == 0 {
			return errQuestionNotFound
		}
		wanted := []importBlock{}
		for i, block := range blocks {
			if isNew[i] {
				wanted = append(wanted, block)
				result.Copied += len(block.Questions)
			} else {
				result.Skipped += len(block.Questions)
			}
		}
		if result.Copied > maxImportQuestions {
			return errTooManyCopies
		}
		chapterIDs, err := chaptersByTitle(ctx, tx, bankID)
		if err != nil {
			return err
		}
		for _, block := range wanted {
			title := strings.ToLower(block.Chapter)
			if _, ok := chapterIDs[title]; ok || title == "" {
				continue
			}
			if chapterIDs[title], err = addChapter(ctx, tx, bankID, block.Chapter); err != nil {
				return err
			}
		}
		return insertBlocks(ctx, tx, bankID, wanted, chapterIDs)
	})
	return result, err
}

var errTooManyCopies = &apiError{400, "too_many_questions", "Mỗi lần chỉ chép được tối đa 500 câu."}
