package main

import (
	"context"
	"encoding/json"
	"errors"
	mathrand "math/rand/v2"
	"net/http"
	"reflect"
	"slices"
	"strconv"
	"time"

	"github.com/jackc/pgx/v5"
)

const (
	maxVersions = 24
	maxPrints   = 20 // per exam, each one keeps a copy of its questions
)

var (
	errPrintNotFound = &apiError{404, "print_not_found", "Không tìm thấy bộ đề in này."}
	errCannotPrint   = &apiError{409, "not_drawable", "Gói câu hỏi chưa đủ câu nên chưa tạo được đề in."}
	errTooManyPrints = &apiError{409, "too_many_prints", "Mỗi bài giữ tối đa 20 bộ đề in. Hãy xóa bộ không dùng nữa."}
)

type printedQuestion struct {
	Number  int64           `json:"number"`
	GroupID *string         `json:"groupId"`
	Type    string          `json:"type"`
	Prompt  string          `json:"prompt"`
	Content json.RawMessage `json:"content"`
	Points  float64         `json:"points"` // on the scale of the test
	Key     json.RawMessage `json:"key"`
}

type printedPlace struct {
	Question int      `json:"question"` // index in questions
	Options  []string `json:"options"`  // ids in the order of this version, null: the original order
}

type printedVersion struct {
	Code      string         `json:"code"`
	Questions []printedPlace `json:"questions"`
}

// printedPaper is a copy of everything on the sheets, so that the answer key still fits them after the bank changes.
type printedPaper struct {
	Title            string            `json:"title"`
	TimeLimitMinutes *int              `json:"timeLimitMinutes"`
	TotalPoints      *float64          `json:"totalPoints"`
	PenalizeWrong    bool              `json:"penalizeWrong"`
	PenaltyRate      *float64          `json:"penaltyRate"`
	TrueFalseScale   string            `json:"trueFalseScale"`
	Groups           []group           `json:"groups"`
	Questions        []printedQuestion `json:"questions"`
	Versions         []printedVersion  `json:"versions"`
}

// arrange shuffles the questions inside each part of the package, keeping groups whole, and the options.
func arrange(paper []newQuestion, shuffleQuestions bool) []printedPlace {
	type unit struct {
		part   int
		places []printedPlace
	}
	var units []unit
	for i, q := range paper {
		options := slices.Clone(q.OptionOrder) // null when the options keep their order
		mathrand.Shuffle(len(options), func(i, j int) { options[i], options[j] = options[j], options[i] })
		if i == 0 || q.GroupID == nil || paper[i-1].GroupID == nil || *q.GroupID != *paper[i-1].GroupID {
			units = append(units, unit{part: q.part})
		}
		last := &units[len(units)-1]
		last.places = append(last.places, printedPlace{i, options})
	}
	if shuffleQuestions {
		mathrand.Shuffle(len(units), func(i, j int) { units[i], units[j] = units[j], units[i] })
		slices.SortStableFunc(units, func(a, b unit) int { return a.part - b.part })
	}
	var places []printedPlace
	for _, u := range units {
		places = append(places, u.places...)
	}
	return places
}

// loadPrinted reads the questions of a drawn paper with their answers, points and shared parts.
func loadPrinted(ctx context.Context, tx pgx.Tx, exam examInfo, paper []newQuestion) ([]printedQuestion, []group, error) {
	ids, groupIDs, points := []string{}, []string{}, []float64{}
	for _, q := range paper {
		ids, points = append(ids, q.QuestionID), append(points, q.Points)
		if q.GroupID != nil {
			groupIDs = append(groupIDs, *q.GroupID)
		}
	}
	rows, _ := tx.Query(ctx, `
		select q.number, q.group_id::text, q.type, q.prompt, q.content, coalesce(ep.points, n.points)::float8, k.answer
		from unnest($1::text[]::uuid[], $2::float8[]) with ordinality as n (id, points, position)
		join public.questions q on q.id = n.id
		join public.question_keys k on k.question_id = q.id
		left join public.exam_points ep on ep.exam_id = $3::uuid and ep.question_number = q.number and $4::boolean
		order by n.position`, ids, points, exam.id, exam.scoring == "free")
	questions, err := pgx.CollectRows(rows, pgx.RowToStructByPos[printedQuestion])
	if err != nil {
		return nil, nil, err
	}
	if exam.TotalPoints != nil {
		sum := 0.0
		for _, q := range questions {
			sum += q.Points
		}
		for i := range questions {
			questions[i].Points *= *exam.TotalPoints / sum
		}
	}
	rows, _ = tx.Query(ctx, `select id::text, prompt from public.question_groups
		where id = any($1::text[]::uuid[])`, groupIDs)
	groups, err := pgx.CollectRows(rows, pgx.RowToStructByPos[group])
	return questions, groups, err
}

// createPrint draws one set of questions and arranges it into several versions. It does not count as an attempt.
func (s *server) createPrint(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	var body struct {
		Versions                         int
		ShuffleQuestions, ShuffleOptions bool
	}
	if err := readBody(r, &body); err != nil {
		return nil, err
	}
	if body.Versions < 1 || body.Versions > maxVersions || body.Versions > 1 && !body.ShuffleQuestions && !body.ShuffleOptions {
		return nil, errInvalidRequest
	}
	var id string
	ctx := r.Context()
	err = s.begin(ctx, func(tx pgx.Tx) error {
		examID, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		var count, number int
		err = tx.QueryRow(ctx, `update public.exams set print_count = print_count + 1 where id = $1::uuid
			returning print_count, (select count(*) from public.printed_papers where exam_id = exams.id)`, examID).Scan(&number, &count)
		if err != nil {
			return err
		}
		if count >= maxPrints {
			return errTooManyPrints
		}
		rows, _ := tx.Query(ctx, examSQL+`e.id = $1::uuid`, examID)
		exam, err := pgx.CollectExactlyOneRow(rows, scanExam)
		if err != nil {
			return err
		}
		exam.shuffleQuestions, exam.shuffleOptions = false, body.ShuffleOptions // arrange does the questions
		drawn, err := drawPaper(ctx, tx, exam, nil)
		if errors.Is(err, errNotReady) || errors.Is(err, errNoNewQuestions) {
			return errCannotPrint
		}
		if err != nil {
			return err
		}
		paper := printedPaper{Title: exam.Title, TimeLimitMinutes: exam.TimeLimitMinutes, TotalPoints: exam.TotalPoints,
			PenalizeWrong: exam.PenalizeWrong, PenaltyRate: exam.PenaltyRate, TrueFalseScale: exam.TrueFalseScale}
		if paper.Questions, paper.Groups, err = loadPrinted(ctx, tx, exam, drawn); err != nil {
			return err
		}
		for i := range body.Versions {
			places := arrange(drawn, body.ShuffleQuestions)
			same := func(v printedVersion) bool { return reflect.DeepEqual(v.Questions, places) }
			// A very short test may not have enough different arrangements.
			for tries := 0; tries < 20 && slices.ContainsFunc(paper.Versions, same); tries++ {
				places = arrange(drawn, body.ShuffleQuestions)
			}
			paper.Versions = append(paper.Versions, printedVersion{strconv.Itoa(number*100 + i + 1), places})
		}
		paperJSON, err := json.Marshal(paper)
		if err != nil {
			return err
		}
		return tx.QueryRow(ctx, `insert into public.printed_papers (exam_id, number, paper)
			values ($1::uuid, $2::int, $3::jsonb) returning id::text`, examID, number, string(paperJSON)).Scan(&id)
	})
	return map[string]string{"id": id}, err
}

func (s *server) listPrints(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	type listedPrint struct {
		ID            string    `json:"id"`
		CreatedAt     time.Time `json:"createdAt"`
		QuestionCount int       `json:"questionCount"`
		Codes         []string  `json:"codes"`
	}
	var prints []listedPrint
	err = pgx.BeginFunc(r.Context(), s.db, func(tx pgx.Tx) error {
		examID, err := lockExam(r, tx, owner.ID)
		if err != nil {
			return err
		}
		rows, _ := tx.Query(r.Context(), `select id::text, created_at, jsonb_array_length(paper -> 'questions'),
			       jsonb_path_query_array(paper, '$.versions[*].code')
			from public.printed_papers where exam_id = $1::uuid order by number desc`, examID)
		prints, err = pgx.CollectRows(rows, pgx.RowToStructByPos[listedPrint])
		return err
	})
	return map[string]any{"prints": prints}, err
}

func (s *server) getPrint(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	id := r.PathValue("print")
	if !uuidPattern.MatchString(id) {
		return nil, errPrintNotFound
	}
	var paper json.RawMessage
	err = s.db.QueryRow(r.Context(), `select p.paper from public.printed_papers p join public.exams e on e.id = p.exam_id
		where p.id = $1::uuid and e.owner_id = $2::uuid`, id, owner.ID).Scan(&paper)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, errPrintNotFound
	}
	return paper, err
}

func (s *server) deletePrint(_ http.ResponseWriter, r *http.Request) (any, error) {
	owner, err := s.lecturer(r)
	if err != nil {
		return nil, err
	}
	id := r.PathValue("print")
	if !uuidPattern.MatchString(id) {
		return nil, errPrintNotFound
	}
	tag, err := s.db.Exec(r.Context(), `delete from public.printed_papers p using public.exams e
		where e.id = p.exam_id and p.id = $1::uuid and e.owner_id = $2::uuid`, id, owner.ID)
	if err == nil && tag.RowsAffected() == 0 {
		err = errPrintNotFound
	}
	return struct{}{}, err
}
