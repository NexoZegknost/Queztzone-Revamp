package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	mathrand "math/rand/v2"
	"net/http"
	"slices"

	"github.com/jackc/pgx/v5"
)

var (
	errPackageNotFound = &apiError{404, "package_not_found", "Không tìm thấy gói câu hỏi này."}
	errPackageUsed     = &apiError{409, "package_used", "Gói đang được dùng trong bài kiểm tra nên chưa xóa được."}
)

var questionTypes = []string{"multiple_choice", "true_false", "numeric"}

type packagePart struct {
	ChapterID *string `json:"chapterId"` // null: every chapter
	Level     *int    `json:"level"`     // null: every level
	Type      *string `json:"type"`      // null: every type
	Draw      string  `json:"draw"`
	GroupSize *int    `json:"groupSize"` // null: single questions
	DrawCount *int    `json:"drawCount"` // questions, or groups; null when draw is all
	Points    float64 `json:"points"`    // of each question
}

type packageInput struct {
	Title string        `json:"title"`
	Parts []packagePart `json:"parts"`
}

// drawable describes what the parts can draw from the bank right now.
type drawable struct {
	PartUnits     []int    `json:"partUnits"` // questions or groups that match each part
	QuestionCount int      `json:"questionCount"`
	SplitAttempts *int     `json:"splitAttempts"` // attempts without a repeated question; null without a split part
	Types         []string `json:"types"`
	HasMultiple   bool     `json:"hasMultipleAnswers"` // some question has several right answers
	Problem       string   `json:"problem"`            // why no paper can be drawn, empty if one can
}

func overlap[T comparable](a, b *T) bool { return a == nil || b == nil || *a == *b }

func (p packagePart) overlaps(o packagePart) bool {
	sameSize := p.Draw == "all" || o.Draw == "all" ||
		(p.GroupSize == nil) == (o.GroupSize == nil) && overlap(p.GroupSize, o.GroupSize)
	return sameSize && overlap(p.ChapterID, o.ChapterID) && overlap(p.Level, o.Level) && overlap(p.Type, o.Type)
}

// checkParts leaves the ranges to the constraints of package_parts, see badReference.
func checkParts(parts []packagePart) error {
	if len(parts) == 0 || len(parts) > 50 {
		return errInvalidRequest
	}
	for i, p := range parts {
		if p.Type != nil && (p.GroupSize != nil || !slices.Contains(questionTypes, *p.Type)) {
			return errInvalidRequest
		}
		if p.GroupSize != nil && *p.GroupSize < 1 || p.DrawCount != nil && *p.DrawCount < 1 ||
			(p.Draw == "all") != (p.DrawCount == nil) || p.ChapterID != nil && !uuidPattern.MatchString(*p.ChapterID) {
			return errInvalidRequest
		}
		for j, o := range parts[:i] {
			if p.overlaps(o) {
				return &apiError{400, "parts_overlap", fmt.Sprintf(
					"Phần %d và phần %d lấy trùng câu hỏi. Chọn chương, mức độ hoặc dạng câu khác nhau.", j+1, i+1)}
			}
		}
	}
	return nil
}

// poolSQL counts what each part can draw, with the same rules as drawSQL in attempts.go.
const poolSQL = `
select count(unit.size)::int, coalesce(sum(unit.size), 0)::int,
       array_remove(array[case when bool_or(unit.choice) then 'multiple_choice' end,
         case when bool_or(unit.truefalse) then 'true_false' end,
         case when bool_or(unit.number) then 'numeric' end], null),
       coalesce(bool_or(unit.multiple), false),
       case when $2::boolean then coalesce(jsonb_agg(unit.numbers) filter (where unit.size > 0), '[]') end
from jsonb_to_recordset($1::jsonb) as p
  (n integer, bank uuid, "chapterId" uuid, level integer, type text, draw text, "groupSize" integer)
left join lateral (
  select count(*) as size, bool_or(q.type = 'multiple_choice') as choice, bool_or(q.type = 'true_false') as truefalse,
         bool_or(q.type = 'numeric') as number, bool_or((q.content ->> 'multiple')::boolean) as multiple,
         jsonb_agg(q.number order by q.group_position) as numbers
  from public.questions q
  left join public.question_groups g on g.id = q.group_id
  where q.bank_id = p.bank and q.status <> 'archived'
    and (p."chapterId" is null or coalesce(g.chapter_id, q.chapter_id) = p."chapterId")
    and (p.level is null or (case when g.id is null then q.level else g.level end) = p.level)
  group by coalesce(q.group_id, q.id), q.group_id is null
  having bool_and(q.status = 'active')
    and (p.type is null or bool_and(q.type = p.type))
    and (p.draw = 'all' or case when q.group_id is null then p."groupSize" is null
                                else count(*) = p."groupSize" end)
) unit on true
group by p.n order by p.n`

type pool struct {
	units, questions int
	types            []string
	multiple         bool
	numbers          [][]int64 // the questions of each unit, only when asked for
}

type bankPart struct {
	N    int    `json:"n"`
	Bank string `json:"bank"`
	packagePart
}

func loadPools(ctx context.Context, db querier, parts []bankPart, withNumbers bool) ([]pool, error) {
	for i := range parts {
		parts[i].N = i
	}
	partsJSON, err := json.Marshal(parts)
	if err != nil {
		return nil, err
	}
	rows, _ := db.Query(ctx, poolSQL, string(partsJSON), withNumbers)
	return pgx.CollectRows(rows, func(row pgx.CollectableRow) (p pool, err error) {
		err = row.Scan(&p.units, &p.questions, &p.types, &p.multiple, &p.numbers)
		return p, err
	})
}

func summarize(parts []packagePart, pools []pool) drawable {
	d := drawable{PartUnits: []int{}, Types: []string{}}
	for i, p := range parts {
		pool := pools[i]
		d.PartUnits = append(d.PartUnits, pool.units)
		d.HasMultiple = d.HasMultiple || pool.multiple
		for _, t := range pool.types {
			if !slices.Contains(d.Types, t) {
				d.Types = append(d.Types, t)
			}
		}
		need := 1
		if p.DrawCount == nil {
			d.QuestionCount += pool.questions
		} else {
			need = *p.DrawCount
			size := 1
			if p.GroupSize != nil {
				size = *p.GroupSize
			}
			d.QuestionCount += need * size
		}
		if pool.units < need && d.Problem == "" {
			unit := "câu"
			if p.GroupSize != nil {
				unit = "nhóm"
			}
			d.Problem = fmt.Sprintf("Phần %d cần %d %s nhưng ngân hàng chỉ có %d %s phù hợp.", i+1, need, unit, pool.units, unit)
		}
		if p.Draw == "split" {
			attempts := pool.units / need
			if d.SplitAttempts == nil || attempts < *d.SplitAttempts {
				d.SplitAttempts = &attempts
			}
		}
	}
	return d
}

// samplePapers draws two attempts of one person, without storing anything.
func samplePapers(parts []packagePart, pools []pool) (papers [2][]int64) {
	for i, p := range parts {
		units := pools[i].numbers
		count := len(units)
		if p.DrawCount != nil {
			count = *p.DrawCount
		}
		for n := range papers {
			switch {
			case p.Draw == "split" && n == 1:
				units = units[count:]
			case p.Draw != "all":
				mathrand.Shuffle(len(units), func(i, j int) { units[i], units[j] = units[j], units[i] })
			}
			for _, unit := range units[:min(count, len(units))] {
				papers[n] = append(papers[n], unit...)
			}
		}
	}
	return papers
}

///////// Endpoints /////////

type listedPackage struct {
	ID        string        `json:"id"`
	BankID    string        `json:"bankId"`
	Title     string        `json:"title"`
	ExamCount int           `json:"examCount"`
	Parts     []packagePart `json:"parts"`
	drawable
}

func loadPackages(ctx context.Context, db querier, ownerID string, id *string) ([]listedPackage, error) {
	rows, _ := db.Query(ctx, `
		select p.id::text, p.bank_id::text, p.title, (select count(*) from public.exams e where e.package_id = p.id)::int,
		       (select coalesce(jsonb_agg(jsonb_build_object('chapterId', pp.chapter_id, 'level', pp.level, 'type', pp.type,
		          'draw', pp.draw, 'groupSize', pp.group_size, 'drawCount', pp.draw_count, 'points', pp.points)
		          order by pp.position), '[]') from public.package_parts pp where pp.package_id = p.id)
		from public.packages p join public.banks b on b.id = p.bank_id
		where b.owner_id = $1::uuid and ($2::uuid is null or p.id = $2::uuid)
		order by p.created_at desc, p.id`, ownerID, id)
	var parts []bankPart
	packages, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (p listedPackage, err error) {
		err = row.Scan(&p.ID, &p.BankID, &p.Title, &p.ExamCount, &p.Parts)
		for _, part := range p.Parts {
			parts = append(parts, bankPart{Bank: p.BankID, packagePart: part})
		}
		return p, err
	})
	if err != nil || len(parts) == 0 {
		return packages, err
	}
	pools, err := loadPools(ctx, db, parts, false)
	if err != nil {
		return nil, err
	}
	for i := range packages {
		n := len(packages[i].Parts)
		packages[i].drawable = summarize(packages[i].Parts, pools[:n])
		pools = pools[n:]
	}
	return packages, nil
}

func (s *server) listPackages(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	packages, err := loadPackages(r.Context(), s.db, owner.ID, nil)
	return map[string]any{"packages": packages}, err
}

func findPackage(ctx context.Context, db querier, ownerID, id string) (listedPackage, error) {
	if !uuidPattern.MatchString(id) {
		return listedPackage{}, errPackageNotFound
	}
	packages, err := loadPackages(ctx, db, ownerID, &id)
	if err != nil {
		return listedPackage{}, err
	}
	if len(packages) == 0 {
		return listedPackage{}, errPackageNotFound
	}
	return packages[0], nil
}

func (s *server) getPackage(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	return findPackage(r.Context(), s.db, owner.ID, r.PathValue("package"))
}

type pricedQuestion struct {
	Number int64   `json:"number"`
	Prompt string  `json:"prompt"`
	Points float64 `json:"points"`
}

// packagePoints returns the points of every question the package can draw, by question number.
func packagePoints(ctx context.Context, db querier, p listedPackage) (map[int64]float64, error) {
	var parts []bankPart
	for _, part := range p.Parts {
		parts = append(parts, bankPart{Bank: p.BankID, packagePart: part})
	}
	pools, err := loadPools(ctx, db, parts, true)
	if err != nil {
		return nil, err
	}
	points := map[int64]float64{}
	for i, pool := range pools {
		for _, unit := range pool.numbers {
			for _, number := range unit {
				points[number] = p.Parts[i].Points
			}
		}
	}
	return points, nil
}

// getPackageQuestions lists every question a package can draw, to give them points one by one.
func (s *server) getPackageQuestions(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	ctx := r.Context()
	p, err := findPackage(ctx, s.db, owner.ID, r.PathValue("package"))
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
	rows, _ := s.db.Query(ctx, `select number, prompt from public.questions
		where number = any($1::bigint[]) and status = 'active' order by number`, numbers)
	questions, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (q pricedQuestion, err error) {
		err = row.Scan(&q.Number, &q.Prompt)
		q.Points = points[q.Number]
		return q, err
	})
	return map[string]any{"questions": questions}, err
}

// tryParts checks parts that are not saved yet and draws two sample papers from them.
func (s *server) tryParts(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct{ Parts []packagePart }
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if err := checkParts(body.Parts); err != nil {
		return nil, err
	}
	var response struct {
		drawable
		BankTypes []string    `json:"bankTypes"` // to offer only the types this bank has
		Papers    *[2][]int64 `json:"papers"`    // question numbers of two attempts in a row
	}
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		// The first one is the whole bank.
		parts := []bankPart{{Bank: bankID, packagePart: packagePart{Draw: "all"}}}
		for _, part := range body.Parts {
			parts = append(parts, bankPart{Bank: bankID, packagePart: part})
		}
		pools, err := loadPools(ctx, tx, parts, true)
		if err != nil {
			return err
		}
		response.BankTypes = pools[0].types
		response.drawable = summarize(body.Parts, pools[1:])
		if response.Problem == "" {
			papers := samplePapers(body.Parts, pools[1:])
			response.Papers = &papers
		}
		return nil
	})
	return response, badReference(err)
}

func readPackage(r *http.Request) (body packageInput, err error) {
	if err := readBody(r, &body); err != nil {
		return body, err
	}
	if body.Title, err = cleanTitle(body.Title); err != nil {
		return body, err
	}
	return body, checkParts(body.Parts)
}

func savePackageParts(ctx context.Context, tx pgx.Tx, id string, parts []packagePart) error {
	partsJSON, err := json.Marshal(parts)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from public.package_parts where package_id = $1::uuid`, id); err != nil {
		return err
	}
	// The join keeps out a chapter of another bank.
	tag, err := tx.Exec(ctx, `
		insert into public.package_parts
		  (package_id, position, chapter_id, level, type, draw, group_size, draw_count, points)
		select k.id, n.position, c.id, (n.part ->> 'level')::int, n.part ->> 'type', n.part ->> 'draw',
		       (n.part ->> 'groupSize')::int, (n.part ->> 'drawCount')::int, (n.part ->> 'points')::numeric
		from public.packages k
		cross join jsonb_array_elements($2::jsonb) with ordinality as n (part, position)
		left join public.chapters c on c.id = (n.part ->> 'chapterId')::uuid and c.bank_id = k.bank_id
		where k.id = $1::uuid and (n.part ->> 'chapterId' is null or c.id is not null)`, id, string(partsJSON))
	if err == nil && tag.RowsAffected() != int64(len(parts)) {
		return errInvalidRequest
	}
	return err
}

func (s *server) createPackage(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	body, err := readPackage(r)
	if err != nil {
		return nil, err
	}
	var id string
	ctx := r.Context()
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		bankID, err := lockBank(r, tx, owner.ID)
		if err != nil {
			return err
		}
		err = tx.QueryRow(ctx, `insert into public.packages (bank_id, title) values ($1::uuid, $2)
			returning id::text`, bankID, body.Title).Scan(&id)
		if err != nil {
			return err
		}
		return savePackageParts(ctx, tx, id, body.Parts)
	})
	return map[string]string{"id": id}, badReference(err)
}

// lockPackage returns errPackageNotFound if the Lecturer does not own the package.
func lockPackage(r *http.Request, tx pgx.Tx, ownerID, id string) error {
	if !uuidPattern.MatchString(id) {
		return errPackageNotFound
	}
	err := tx.QueryRow(r.Context(), `select p.id::text from public.packages p join public.banks b on b.id = p.bank_id
		where p.id = $1::uuid and b.owner_id = $2::uuid for update of p`, id, ownerID).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return errPackageNotFound
	}
	return err
}

func (s *server) updatePackage(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	body, err := readPackage(r)
	if err != nil {
		return nil, err
	}
	ctx, id := r.Context(), r.PathValue("package")
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockPackage(r, tx, owner.ID, id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `update public.packages set title = $2 where id = $1::uuid`, id, body.Title); err != nil {
			return err
		}
		return savePackageParts(ctx, tx, id, body.Parts)
	})
	return struct{}{}, badReference(err)
}

func (s *server) deletePackage(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	ctx, id := r.Context(), r.PathValue("package")
	err = pgx.BeginFunc(ctx, s.db, func(tx pgx.Tx) error {
		if err := lockPackage(r, tx, owner.ID, id); err != nil {
			return err
		}
		var used bool
		err := tx.QueryRow(ctx, `select exists (select 1 from public.exams where package_id = $1::uuid)`, id).Scan(&used)
		if err != nil {
			return err
		}
		if used {
			return errPackageUsed
		}
		_, err = tx.Exec(ctx, `delete from public.packages where id = $1::uuid`, id)
		return err
	})
	return struct{}{}, err
}
