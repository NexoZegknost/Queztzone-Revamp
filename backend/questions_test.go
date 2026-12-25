package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/jpeg"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const sampleBank = "5a3b1c00-0000-4000-8000-000000000002"

// lecturerOfSample signs in as the owner of the sample bank.
func (a app) lecturerOfSample() browser {
	b := a.browser()
	a.exec(`update public.banks set owner_id = $1::uuid`, b.signIn("lecturer"))
	return b
}

func (b browser) newBank(title string) string {
	b.Helper()
	var bank struct{ ID string }
	b.call("POST", "/api/banks", `{"title":"`+title+`"}`, 200, &bank)
	return bank.ID
}

type questionList struct {
	Questions []listedQuestion
	Groups    []group
	Total     int
}

func (l questionList) numbers() (numbers []int64) {
	for _, q := range l.Questions {
		numbers = append(numbers, q.Number)
	}
	return numbers
}

func (b browser) list(bank, query string) (list questionList) {
	b.Helper()
	b.call("GET", "/api/banks/"+bank+"/questions?"+query, "", 200, &list)
	return list
}

type editedQuestion struct {
	bankQuestion
	Siblings       []sibling
	Previous, Next *int64
	Position       *int
	Total          int
}

func (b browser) question(number int64) (q editedQuestion) {
	b.Helper()
	b.call("GET", fmt.Sprintf("/api/questions/%d", number), "", 200, &q)
	return q
}

// save sends q back after the test has changed it.
func (b browser) save(q editedQuestion) (saved savedQuestion) {
	b.Helper()
	body, _ := json.Marshal(q.questionInput)
	b.call("PUT", fmt.Sprintf("/api/questions/%d", q.Number), string(body), 200, &saved)
	return saved
}

func questionBody(prompt, status, more string) string {
	return fmt.Sprintf(`{"type":"multiple_choice","prompt":%q,"status":%q,"explanation":"",
		"content":{"options":[{"id":"x1","text":"1"},{"id":"x2","text":"2"}]},"answer":{"correct":["x2"]}%s}`,
		prompt, status, more)
}

func TestBank(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.signIn("lecturer")
	b.fail("POST", "/api/banks", `{"title":" "}`, errInvalidTitle)
	bankID := b.newBank("Toán 9")
	path := "/api/banks/" + bankID

	var first, again chapter
	b.call("POST", path+"/chapters", `{"title":"Căn bậc hai"}`, 200, &first)
	b.call("POST", path+"/chapters", `{"title":" căn bậc hai "}`, 200, &again)
	if first != again {
		t.Errorf("same chapter name: got %v, want %v", again, first)
	}
	b.call("PUT", path, `{"title":"Toán 9A","chapters":[{"title":"Hàm số"},{"id":"`+first.ID+`","title":"Căn"}]}`, 200, nil)
	var list struct{ Banks []bank }
	b.call("GET", "/api/banks", "", 200, &list)
	if len(list.Banks) != 1 || list.Banks[0].Title != "Toán 9A" || len(list.Banks[0].Chapters) != 2 ||
		list.Banks[0].Chapters[0].Title != "Hàm số" || list.Banks[0].Chapters[1] != (chapter{first.ID, "Căn"}) {
		t.Fatalf("banks: %+v", list)
	}

	// Drafts may be unfinished, questions in use may not.
	b.fail("POST", path+"/questions", questionBody(" ", "active", ""), errIncomplete)
	b.fail("POST", path+"/questions", strings.Replace(questionBody("?", "active", ""), `["x2"]`, `[]`, 1), errIncomplete)
	for _, bad := range []string{
		`{}`,
		strings.Replace(questionBody("?", "draft", ""), `["x2"]`, `["x3"]`, 1),      // not an option
		strings.Replace(questionBody("?", "draft", ""), `["x2"]`, `["x1","x2"]`, 1), // only one may be right
		strings.Replace(questionBody("?", "draft", ""), `"x1"`, `"x2"`, 1),
		questionBody("?", "archived", ""),
		questionBody("?", "draft", `,"level":6`),
		questionBody("?", "draft", `,"chapterId":"abc"`),
		questionBody("?", "draft", `,"chapterId":"`+client1+`"`),
		questionBody("?", "draft", `,"group":{"id":"5a3b1c00-0000-4000-8000-000000000003","prompt":"x"}`), // another bank
		strings.Replace(questionBody("?", "draft", ""), `"?"`, `"\u0000"`, 1),
	} {
		b.fail("POST", path+"/questions", bad, errInvalidRequest)
	}

	var single, grouped, second savedQuestion
	b.call("POST", path+"/questions", questionBody("Tính $x$", "draft", `,"level":2,"chapterId":"`+first.ID+`"`), 200, &single)
	b.call("POST", path+"/questions", questionBody("Câu một", "active", `,"group":{"prompt":"Đoạn văn","chapterId":"`+first.ID+`","level":3}`), 200, &grouped)
	b.call("POST", path+"/questions", questionBody("Câu hai", "draft", `,"group":{"id":"`+*grouped.GroupID+`","prompt":"Đoạn văn mới"}`), 200, &second)
	all := []int64{single.Number, grouped.Number, second.Number}
	for query, want := range map[string][]int64{
		"":                                     all,
		"chapter=" + first.ID:                  all[:1], // the last save took the group out of its chapter
		"chapter=none":                         all[1:],
		"level=2":                              all[:1],
		"level=none":                           all[1:],
		"status=active":                        all[1:2],
		"status=archived":                      nil,
		"type=numeric":                         nil,
		"q=TÍNH":                               all[:1],
		"q=văn+mới":                            all[1:],
		fmt.Sprintf("q=%%23%d", second.Number): all[2:],
		"offset=2":                             all[2:],
	} {
		if got := b.list(bankID, query).numbers(); !slices.Equal(got, want) {
			t.Errorf("list %q: got %v, want %v", query, got, want)
		}
	}
	if list := b.list(bankID, ""); len(list.Groups) != 1 || list.Groups[0].Prompt != "Đoạn văn mới" || list.Total != 3 {
		t.Errorf("list: %+v", list)
	}

	q := b.question(grouped.Number)
	if *q.Previous != single.Number || *q.Next != second.Number || *q.Position != 2 || q.Total != 3 ||
		q.Used || len(q.Siblings) != 2 || q.Siblings[1] != (sibling{second.Number, "draft"}) {
		t.Errorf("question: %+v", q)
	}
	q.Group.Prompt = ""
	body, _ := json.Marshal(q.questionInput)
	b.fail("PUT", fmt.Sprintf("/api/questions/%d", q.Number), string(body), errIncomplete)

	// The chapter of a question in a group is the chapter of the group.
	b.call("PATCH", path+"/questions", fmt.Sprintf(`{"questions":[{"number":%d,"chapterId":%q,"level":5,"status":"draft"},
		{"number":%d,"chapterId":null,"level":null,"status":"archived"}]}`, second.Number, first.ID, single.Number), 200, nil)
	if got := b.list(bankID, "chapter="+first.ID).numbers(); !slices.Equal(got, all[1:]) {
		t.Errorf("chapter of the group: got %v", got)
	}
	if got := b.list(bankID, "status=archived").numbers(); !slices.Equal(got, all[:1]) {
		t.Errorf("archived: got %v", got)
	}
	if q := b.question(single.Number); q.Position != nil || q.Total != 2 {
		t.Errorf("archived question: %+v", q)
	}
	a.exec(`update public.questions set prompt = '' where number = $1`, second.Number)
	b.fail("PATCH", path+"/questions", fmt.Sprintf(`{"questions":[{"number":%d,"status":"active"}]}`, second.Number), errIncomplete)

	for _, number := range all {
		var deleted struct{ Archived bool }
		b.call("DELETE", fmt.Sprintf("/api/questions/%d", number), "", 200, &deleted)
		if deleted.Archived {
			t.Errorf("question %d was not used, but is still there", number)
		}
	}
	var left int
	if err := a.db.QueryRow(t.Context(), `select count(*) from public.question_groups where bank_id = $1::uuid`, bankID).Scan(&left); err != nil || left != 0 {
		t.Errorf("empty groups left: %d, %v", left, err)
	}

	b.call("PUT", path, `{"title":"Toán 9A","removed":["`+first.ID+`"]}`, 200, nil)
	b.call("GET", "/api/banks", "", 200, &list)
	if len(list.Banks[0].Chapters) != 1 || list.Banks[0].Chapters[0].Title != "Hàm số" {
		t.Errorf("chapters: %+v", list.Banks[0].Chapters)
	}
	a.exec(`insert into public.packages (id, bank_id, title) values ($1::uuid, $2::uuid, 'Gói')`, client1, bankID)
	a.exec(`insert into public.package_parts (package_id, position, chapter_id, draw) values ($1::uuid, 1, $2::uuid, 'all')`,
		client1, list.Banks[0].Chapters[0].ID)
	b.fail("PUT", path, `{"title":"Toán","removed":["`+list.Banks[0].Chapters[0].ID+`"]}`, errChapterUsed)
}

func TestUsedQuestion(t *testing.T) {
	a := newApp(t)
	b, learner := a.lecturerOfSample(), a.browser()
	a.exec(`update public.package_parts set draw = 'all', draw_count = null, group_size = null where position = 1`)
	a.exec(`delete from public.package_parts where position = 2`)

	learner.start(sampleCode, `{"name":"An"}`)
	paper := learner.open(sampleCode, client1, device1).Attempt
	learner.call("POST", "/api/exams/"+sampleCode+"/attempt/submit", saveBody(client1, 1, a.answers(paper.Questions)...), 200, nil)
	check := func(score float64, number int64, prompt string) {
		t.Helper()
		var result struct {
			Score     float64
			Questions []question
		}
		learner.call("GET", "/api/exams/"+sampleCode+"/attempt/result", "", 200, &result)
		i := slices.IndexFunc(result.Questions, func(q question) bool { return q.Number == number })
		if result.Score != score || result.Questions[i].Prompt != prompt {
			t.Fatalf("got score %v, prompt %q, want %v, %q", result.Score, result.Questions[i].Prompt, score, prompt)
		}
	}

	single := b.list(sampleBank, "q="+"nguyên+tố").Questions[0]
	q := b.question(single.Number)
	if !q.Used {
		t.Fatal("the question has been used")
	}
	check(10, q.Number, q.Prompt)

	// A new answer scores the submitted attempt again.
	rightAnswer := q.Answer
	q.Answer = json.RawMessage(`{"correct":[` + strings.Split(strings.Split(string(q.Answer), "[")[1], ",")[0] + `]}`)
	if saved := b.save(q); saved.Regraded != 1 || saved.NewVersion {
		t.Fatalf("new answer: %+v", saved)
	}
	check(9.17, q.Number, q.Prompt) // 11 of 12
	q.Answer = rightAnswer
	b.save(q)
	q.Explanation = "Vì vậy."
	if saved := b.save(q); saved.Regraded != 0 || saved.NewVersion {
		t.Fatalf("new explanation: %+v", saved)
	}
	check(10, q.Number, q.Prompt)

	// New text makes a new version, and the submitted attempt keeps the old one.
	oldPrompt := q.Prompt
	for i := range 2 { // the second save changes the new version, which nobody has used
		q.Prompt = fmt.Sprintf("Đề mới %d", i)
		if saved := b.save(q); saved.NewVersion != (i == 0) || saved.Regraded != 0 {
			t.Fatalf("new prompt %d: %+v", i, saved)
		}
	}
	check(10, q.Number, oldPrompt)
	if got := b.question(q.Number); got.Prompt != q.Prompt || got.Explanation != "Vì vậy." || !got.Used {
		t.Fatalf("new version: %+v", got)
	}
	if list := b.list(sampleBank, ""); list.Total != 18 {
		t.Errorf("old versions are listed: %d", list.Total)
	}

	// The same for the shared part of a group.
	inGroup := b.question(b.list(sampleBank, "q=bốn+tháng").Questions[0].Number)
	oldGroup := *inGroup.Group.ID
	inGroup.Group.Prompt = "Bảng mới"
	if saved := b.save(inGroup); *saved.GroupID == oldGroup || saved.NewVersion {
		t.Fatalf("new shared part: %+v", saved)
	}
	if got := b.question(inGroup.Number); len(got.Siblings) != 3 || got.Group.Prompt != "Bảng mới" {
		t.Errorf("group: %+v", got)
	}
	var oldText string
	if err := a.db.QueryRow(t.Context(), `select prompt from public.question_groups where id = $1::uuid`, oldGroup).Scan(&oldText); err != nil || !strings.HasPrefix(oldText, "Bảng dưới") {
		t.Errorf("old shared part: %q, %v", oldText, err)
	}

	// Deleting a used question archives it, and it can be brought back.
	var deleted struct{ Archived bool }
	b.call("DELETE", fmt.Sprintf("/api/questions/%d", q.Number), "", 200, &deleted)
	if archived := b.list(sampleBank, "status=archived"); !deleted.Archived || archived.Total != 1 {
		t.Fatalf("archived: %v, %+v", deleted, archived)
	}
	b.call("PATCH", "/api/banks/"+sampleBank+"/questions",
		fmt.Sprintf(`{"questions":[{"number":%d,"status":"active"}]}`, q.Number), 200, nil)
	if list := b.list(sampleBank, "status=active"); list.Total != 18 {
		t.Errorf("restored: %d", list.Total)
	}
}

func TestUsedQuestionKeepsAnswer(t *testing.T) {
	a := newApp(t)
	b, learner := a.lecturerOfSample(), a.browser()
	a.exec(`update public.package_parts set draw = 'all', draw_count = null, group_size = null where position = 1`)
	a.exec(`delete from public.package_parts where position = 2`)
	learner.start(sampleCode, `{"name":"An"}`)
	learner.open(sampleCode, client1, device1)

	number := b.list(sampleBank, "q="+"nguyên+tố").Questions[0].Number
	b.fail("PUT", fmt.Sprintf("/api/questions/%d", number), questionBodyWithoutAnswer(b.question(number)), errIncomplete)
	learner.call("POST", "/api/exams/"+sampleCode+"/attempt/submit", saveBody(client1, 1), 200, nil)
}

func questionBodyWithoutAnswer(q editedQuestion) string {
	q.Status, q.Answer = "draft", json.RawMessage(`{"correct":[]}`)
	body, _ := json.Marshal(q)
	return string(body)
}

func TestQuestionAccess(t *testing.T) {
	a := newApp(t)
	owner := a.lecturerOfSample()
	number := owner.list(sampleBank, "").Questions[0].Number
	guest, learner, other := a.browser(), a.browser(), a.browser()
	learner.signIn("learner")
	other.signIn("lecturer")
	ownBank := other.newBank("Của tôi")

	bankPath, questionPath := "/api/banks/"+sampleBank, fmt.Sprintf("/api/questions/%d", number)
	for _, request := range []struct {
		method, path, body string
		want               *apiError // for another Lecturer; nil: allowed
	}{
		{"GET", "/api/banks", "", nil},
		{"POST", "/api/banks", `{"title":"A"}`, nil},
		{"PUT", bankPath, `{"title":"A"}`, errBankNotFound},
		{"POST", bankPath + "/chapters", `{"title":"A"}`, errBankNotFound},
		{"GET", bankPath + "/questions", "", errBankNotFound},
		{"POST", bankPath + "/questions", questionBody("?", "draft", ""), errBankNotFound},
		{"PATCH", bankPath + "/questions", `{"questions":[]}`, errBankNotFound},
		{"PATCH", "/api/banks/" + ownBank + "/questions",
			fmt.Sprintf(`{"questions":[{"number":%d,"status":"archived"}]}`, number), errQuestionNotFound},
		{"GET", questionPath, "", errQuestionNotFound},
		{"PUT", questionPath, questionBody("?", "draft", ""), errQuestionNotFound},
		{"DELETE", questionPath, "", errQuestionNotFound},
		{"POST", "/api/images", "x", errInvalidImage},
		{"POST", "/api/audio", "x", errInvalidAudio},
	} {
		guest.fail(request.method, request.path, request.body, errNotSignedIn)
		learner.fail(request.method, request.path, request.body, errLecturerOnly)
		if request.want == nil {
			other.call(request.method, request.path, request.body, 200, nil)
		} else {
			other.fail(request.method, request.path, request.body, request.want)
		}
	}
	if list := owner.list(sampleBank, ""); list.Total != 18 {
		t.Errorf("the bank was changed: %+v", list)
	}
	if raw := other.call("GET", "/api/banks", "", 200, nil); strings.Contains(raw, sampleBank) {
		t.Errorf("another Lecturer's bank is listed: %s", raw)
	}
}

func jpegOf(width, height int) string {
	var data bytes.Buffer
	jpeg.Encode(&data, image.NewGray(image.Rect(0, 0, width, height)), nil)
	return data.String()
}

func TestUploadImage(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	id := b.signIn("lecturer")
	b.fail("POST", "/api/images", "<svg></svg>", errInvalidImage)
	b.fail("POST", "/api/images", jpegOf(1601, 1), errInvalidImage)
	b.fail("POST", "/api/images", jpegOf(10, 10)+strings.Repeat("x", maxImageBytes), errInvalidImage)
	picture := jpegOf(1600, 20)
	var uploaded struct{ Path string }
	b.call("POST", "/api/images", picture, 200, &uploaded)
	if got := b.call("GET", uploaded.Path, "", 200, nil); got != picture {
		t.Error("the stored image is different")
	}
	a.exec(`insert into public.images (owner_id, byte_size) select $1::uuid, 2 << 20 from generate_series(1, 99)`, id)
	a.exec(`insert into public.images (owner_id, byte_size) values ($1::uuid, $2::int)`, id, 2<<20-2*len(picture)+1)
	b.fail("POST", "/api/images", picture, errTooManyImages)
}

func TestSupabaseStorage(t *testing.T) {
	status := http.StatusOK
	storage := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		if r.Method != "POST" || r.URL.Path != "/storage/v1/object/images/"+client1+".jpg" || string(body) != "data" ||
			r.Header.Get("apikey") != "secret" || r.Header.Get("Content-Type") != "image/jpeg" {
			t.Errorf("upload: %s %s %v", r.Method, r.URL, r.Header)
		}
		w.WriteHeader(status)
	}))
	defer storage.Close()
	store := imageStore{supabaseURL: storage.URL, supabaseKey: "secret"}
	if err := store.save(t.Context(), client1+".jpg", "image/jpeg", []byte("data")); err != nil {
		t.Error(err)
	}
	status = http.StatusForbidden
	if err := store.save(t.Context(), client1+".jpg", "image/jpeg", []byte("data")); err == nil {
		t.Error("a refused upload must fail")
	}
	w, r := httptest.NewRecorder(), httptest.NewRequest("GET", "/images/"+client1, nil)
	r.SetPathValue("id", client1)
	store.serve(w, r)
	if want := storage.URL + "/storage/v1/object/public/images/" + client1 + ".jpg"; w.Header().Get("Location") != want {
		t.Errorf("redirect: %q", w.Header().Get("Location"))
	}
	w, r = httptest.NewRecorder(), httptest.NewRequest("GET", "/audio/"+client1+".mp3", nil)
	r.SetPathValue("file", client1+".mp3")
	store.serveAudio(w, r)
	if want := storage.URL + "/storage/v1/object/public/images/audio/" + client1 + ".mp3"; w.Header().Get("Location") != want {
		t.Errorf("redirect: %q", w.Header().Get("Location"))
	}
}

// A question must not change between being drawn and the attempt being stored.
func TestDrawnQuestionIsLocked(t *testing.T) {
	a := newApp(t)
	ctx := t.Context()
	exam, err := findExam(ctx, a.db, sampleCode)
	if err != nil {
		t.Fatal(err)
	}
	other, err := pgx.ConnectConfig(ctx, a.db.Config().ConnConfig)
	if err != nil {
		t.Fatal(err)
	}
	defer other.Close(ctx)
	tx, err := a.db.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	paper, err := drawPaper(ctx, tx, exam, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, err = other.Exec(ctx, `select 1 from public.questions where id = $1::uuid for update nowait`, paper[0].QuestionID)
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "55P03" {
		t.Errorf("the question is not locked: %v", err)
	}
}

func TestDeadlockIsRetried(t *testing.T) {
	a := newApp(t)
	s := &server{db: a.db}
	for _, tc := range []struct {
		code  string
		calls int
	}{{"40P01", 2}, {"23514", 1}} {
		calls := 0
		err := s.begin(t.Context(), func(pgx.Tx) error {
			if calls++; calls == 1 {
				return &pgconn.PgError{Code: tc.code}
			}
			return nil
		})
		if calls != tc.calls || (err == nil) != (tc.calls == 2) {
			t.Errorf("%s: %d calls, %v", tc.code, calls, err)
		}
	}
}
