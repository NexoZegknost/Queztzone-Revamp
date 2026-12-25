package main

import (
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
	"time"
)

const samplePackage = "5a3b1c00-0000-4000-8000-000000000004"

// ownerOfSample signs in as the owner of the sample bank and its tests.
func (a app) ownerOfSample() browser {
	b := a.lecturerOfSample()
	a.exec(`update public.exams set owner_id = (select owner_id from public.banks where id = $1::uuid)`, sampleBank)
	return b
}

func part(more string) string { return `{"draw":"random","drawCount":1,"points":1` + more + `}` }

type tried struct {
	drawable
	BankTypes []string
	Papers    [][]int64
}

func TestPackageParts(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	const path = "/api/banks/" + sampleBank + "/packages/try"
	try := func(parts ...string) (got tried) {
		t.Helper()
		b.call("POST", path, `{"parts":[`+strings.Join(parts, ",")+`]}`, 200, &got)
		return got
	}

	// The sample bank has 15 single questions and a group of 3.
	got := try(`{"draw":"split","drawCount":4,"points":1}`, `{"draw":"random","groupSize":3,"drawCount":1,"points":1}`)
	if !slices.Equal(got.PartUnits, []int{15, 1}) || got.QuestionCount != 7 || *got.SplitAttempts != 3 || got.Problem != "" ||
		!slices.Equal(got.BankTypes, []string{"multiple_choice", "numeric", "true_false"}) {
		t.Errorf("two parts: %+v", got)
	}
	first, second := got.Papers[0], got.Papers[1]
	if len(first) != 7 || len(second) != 7 {
		t.Fatalf("papers: %v", got.Papers)
	}
	for _, number := range first[:4] {
		if slices.Contains(second, number) {
			t.Errorf("split drew #%d twice: %v", number, got.Papers)
		}
	}
	if !slices.Equal(first[4:], second[4:]) || !slices.IsSorted(first[4:]) {
		t.Errorf("the only group should be whole and in order: %v", got.Papers)
	}
	if got := try(`{"draw":"all","points":1}`); got.QuestionCount != 18 || got.PartUnits[0] != 16 || !got.HasMultiple || got.SplitAttempts != nil {
		t.Errorf("all: %+v", got)
	}
	if got := try(`{"draw":"random","drawCount":16,"points":1}`); got.Problem == "" || got.Papers != nil {
		t.Errorf("not enough questions: %+v", got)
	}
	if got := try(`{"draw":"split","drawCount":8,"points":1}`); got.Problem != "" || *got.SplitAttempts != 1 || len(got.Papers[1]) != 7 {
		t.Errorf("one split attempt only: %+v", got)
	}
	if got := try(part(`,"type":"numeric","level":5`)); got.PartUnits[0] != 0 || got.Problem == "" {
		t.Errorf("no such question: %+v", got)
	}

	overlapError := &apiError{status: 400, Code: "parts_overlap"}
	for _, c := range []struct {
		a, b string
		want *apiError
	}{
		{part(``), part(`,"level":2`), overlapError},
		{part(`,"level":1`), part(`,"level":2`), nil},
		{part(``), part(`,"groupSize":3`), nil},
		{part(`,"groupSize":2`), part(`,"groupSize":3`), nil},
		{part(`,"groupSize":3`), `{"draw":"all","points":1}`, overlapError},
		{part(`,"type":"numeric"`), part(`,"type":"true_false"`), nil},
		{part(`,"type":"numeric"`), part(``), overlapError},
		{part(``), `{"draw":"all","drawCount":1,"points":1}`, errInvalidRequest},
		{part(``), `{"draw":"random","points":1}`, errInvalidRequest},
		{part(``), part(`,"groupSize":3,"type":"numeric"`), errInvalidRequest},
		{part(``), part(`,"chapterId":"x"`), errInvalidRequest},
	} {
		body := `{"parts":[` + c.a + `,` + c.b + `]}`
		if c.want == nil {
			b.call("POST", path, body, 200, nil)
		} else {
			b.fail("POST", path, body, c.want)
		}
	}
	b.fail("POST", path, `{"parts":[]}`, errInvalidRequest)
}

func TestPackages(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	otherBank := b.newBank("Khác")
	var c chapter
	b.call("POST", "/api/banks/"+otherBank+"/chapters", `{"title":"Chương 1"}`, 200, &c)

	path := "/api/banks/" + sampleBank + "/packages"
	b.fail("POST", path, `{"title":" ","parts":[`+part(``)+`]}`, errInvalidTitle)
	b.fail("POST", path, `{"title":"A","parts":[`+part(`,"chapterId":"`+c.ID+`"`)+`]}`, errInvalidRequest)
	b.fail("POST", path, `{"title":"A","parts":[`+part(`,"level":6`)+`]}`, errInvalidRequest)
	b.fail("POST", path, `{"title":"A","parts":[{"draw":"all","points":0}]}`, errInvalidRequest)
	b.fail("POST", path, `{"title":"A","parts":[{"draw":"all","points":1000000}]}`, errInvalidRequest)
	var saved struct{ ID string }
	b.call("POST", path, `{"title":"A","parts":[`+part(`,"level":1`)+`,`+part(`,"level":2`)+`]}`, 200, &saved)
	b.call("PUT", "/api/packages/"+saved.ID, `{"title":"B","parts":[{"draw":"split","drawCount":2,"level":2,"points":0.5}]}`, 200, nil)

	var list struct{ Packages []listedPackage }
	b.call("GET", "/api/packages", "", 200, &list)
	if len(list.Packages) != 3 || list.Packages[0].Title != "B" || len(list.Packages[0].Parts) != 1 ||
		list.Packages[0].Parts[0].Points != 0.5 || list.Packages[0].QuestionCount != 2 || list.Packages[0].PartUnits[0] != 5 ||
		list.Packages[1].ExamCount != 3 || list.Packages[1].QuestionCount != 11 {
		t.Fatalf("list: %+v", list.Packages)
	}
	var questions struct{ Questions []pricedQuestion }
	b.call("GET", "/api/packages/"+saved.ID+"/questions", "", 200, &questions)
	if len(questions.Questions) != 5 || questions.Questions[0].Points != 0.5 || questions.Questions[0].Prompt == "" {
		t.Errorf("questions: %+v", questions)
	}

	b.fail("DELETE", "/api/packages/"+samplePackage, "", errPackageUsed)
	b.call("DELETE", "/api/packages/"+saved.ID, "", 200, nil)
	b.fail("GET", "/api/packages/"+saved.ID, "", errPackageNotFound)
}

type ownExam struct {
	examSettings
	Points       []examPoints
	Code         string
	AttemptCount int
	HiddenReason *string
}

func (b browser) exam(id string) (e ownExam) {
	b.Helper()
	b.call("GET", "/api/manage/exams/"+id, "", 200, &e)
	return e
}

func newSettings() examInput {
	on := true
	return examInput{examSettings: examSettings{
		Title: "Giữa kỳ", PackageID: samplePackage, InfoFields: []string{"owner"}, Access: "restricted",
		AllowGuests: true, ShowScore: "after_submit", ShowAnswers: "after_submit", Display: "full",
		Scoring: "fair", TrueFalseScale: "even", Mode: "exam", EmailScores: &on,
	}}
}

func toJSON(value any) string {
	raw, _ := json.Marshal(value)
	return string(raw)
}

func TestExamSettings(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	const path = "/api/manage/exams"
	settings := newSettings()
	var saved struct{ ID string }
	b.call("POST", path, toJSON(settings), 200, &saved)
	e := b.exam(saved.ID)
	if !fullCodePattern.MatchString(e.Code) || !examCodePattern.MatchString(strings.ReplaceAll(e.Code, "-", "")) ||
		toJSON(e.examSettings) != toJSON(settings.examSettings) || e.AttemptCount != 0 {
		t.Fatalf("created: %+v", e)
	}

	// Every setting is stored and read back.
	number := func(n int) *int { return &n }
	opens, closes := time.Now().Add(-time.Hour).UTC().Truncate(time.Second), time.Now().Add(time.Hour).UTC().Truncate(time.Second)
	ten, rate, key, off := 10.0, 0.3333, "Lớp 9A", false
	settings.examSettings = examSettings{
		Title: "Cuối kỳ", PackageID: samplePackage, Description: "**a**", Rules: "b", InfoFields: []string{"owner", "rules"},
		Access: "public", ShuffleQuestions: true, ShuffleOptions: true, OpensAt: &opens, ClosesAt: &closes,
		TimeLimitMinutes: number(45), MaxAttempts: number(2), AllowGuests: true, Safekey: &key, RequireJoinkey: true,
		ShowScore: "after_close", ShowAnswers: "never", Display: "paged", QuestionsPerPage: number(5), Scoring: "fair",
		MultiplyByLevel: true, TrueFalseScale: "thpt_2025", TotalPoints: &ten, PenalizeWrong: true, PenaltyRate: &rate,
		Mode: "exam", EmailScores: &off,
	}
	b.call("PUT", path+"/"+saved.ID, toJSON(settings), 200, nil)
	if got := b.exam(saved.ID); toJSON(got.examSettings) != toJSON(settings.examSettings) || got.Code != e.Code {
		t.Fatalf("stored %s\nwant %s", toJSON(got.examSettings), toJSON(settings.examSettings))
	}
	settings.NewCode = true
	b.call("PUT", path+"/"+saved.ID, toJSON(settings), 200, nil)
	a.browser().fail("GET", "/api/exams/"+e.Code, "", errNotFound)
	a.browser().call("GET", "/api/exams/"+b.exam(saved.ID).Code, "", 200, nil)

	for name, change := range map[string]func(*examInput){
		"closes before it opens":       func(e *examInput) { e.ClosesAt = &opens },
		"guests cannot be counted":     func(e *examInput) { e.RequireJoinkey = false },
		"release without closing time": func(e *examInput) { e.ClosesAt = nil },
		"answers before the score":     func(e *examInput) { e.ShowAnswers = "after_submit" },
		"unknown display":              func(e *examInput) { e.Display = "x" },
		"no page size":                 func(e *examInput) { e.QuestionsPerPage = nil },
		"unknown info field":           func(e *examInput) { e.InfoFields = []string{"x"} },
		"empty safekey":                func(e *examInput) { blank := " "; e.Safekey = &blank },
		"zero character":               func(e *examInput) { e.Rules = "\x00" },
		"score out of range":           func(e *examInput) { big := 1e9; e.TotalPoints = &big },
	} {
		wrong := settings
		change(&wrong)
		t.Run(name, func(t *testing.T) {
			b := b
			b.T = t
			b.fail("PUT", path+"/"+saved.ID, toJSON(wrong), errInvalidRequest)
		})
	}

	// Free scoring gives single questions their own points.
	free := newSettings()
	free.Scoring = "free"
	numbers := b.list(sampleBank, "").numbers()
	free.Points = []examPoints{{numbers[0], 2.5}, {999999, 3}}
	b.call("PUT", path+"/"+saved.ID, toJSON(free), 200, nil)
	if got := b.exam(saved.ID).Points; len(got) != 1 || got[0] != free.Points[0] {
		t.Errorf("points: %+v", got)
	}

	// A test cannot be opened when its package cannot make a paper, but it can be kept private.
	var short struct{ ID string }
	b.call("POST", "/api/banks/"+sampleBank+"/packages", `{"title":"Thiếu","parts":[{"draw":"random","drawCount":99,"points":1}]}`, 200, &short)
	free.PackageID = short.ID
	b.fail("PUT", path+"/"+saved.ID, toJSON(free), errNotDrawable)
	free.Access = "private"
	b.call("PUT", path+"/"+saved.ID, toJSON(free), 200, nil)

	b.call("DELETE", path+"/"+saved.ID, "", 200, nil)
	b.fail("GET", path+"/"+saved.ID, "", errExamNotFound)
}

func (b browser) attempts(id, query string) (list struct {
	Attempts []listedAttempt
	Total    int
}) {
	b.Helper()
	b.call("GET", "/api/manage/exams/"+id+"/attempts?"+query, "", 200, &list)
	return list
}

func TestManageAttempts(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	var exams struct {
		Exams []struct {
			ID, Code     string
			AttemptCount int
		}
	}
	guest, late := a.browser(), a.browser()
	resumeCode := guest.start(sampleCode, `{"name":"An"}`)
	late.start(sampleCode, `{"name":"Cúc"}`)
	b.call("GET", "/api/manage/exams", "", 200, &exams)
	i := slices.IndexFunc(exams.Exams, func(e struct {
		ID, Code     string
		AttemptCount int
	}) bool {
		return e.Code == sampleCode
	})
	if len(exams.Exams) != 5 || i < 0 || exams.Exams[i].AttemptCount != 2 {
		t.Fatalf("exams: %+v", exams)
	}
	id := exams.Exams[i].ID

	an := b.attempts(id, "q=an").Attempts
	if len(an) != 1 || an[0].LearnerName != "An" || *an[0].ResumeCode != resumeCode || an[0].Email != nil ||
		an[0].QuestionCount != 11 || an[0].Score != nil || *an[0].SecondsLeft > 45*60 {
		t.Fatalf("running: %+v", an)
	}
	extra := "/api/manage/attempts/" + an[0].ID + "/extra-time"
	b.fail("POST", extra, `{"minutes":0}`, errInvalidRequest)
	b.call("POST", extra, `{"minutes":10}`, 200, nil)
	if got := b.attempts(id, "q=An").Attempts[0]; got.ExtraMinutes != 10 || *got.SecondsLeft < 54*60 {
		t.Errorf("extra time: %+v", got)
	}
	b.fail("DELETE", "/api/manage/attempts/"+an[0].ID, "", errAttemptRunning)

	// Both started an hour ago. The extra time keeps An's attempt open, the other one is submitted when listed.
	a.exec(`update public.attempts set started_at = now() - interval '50 minutes'`)
	list := b.attempts(id, "")
	for _, got := range list.Attempts {
		if (got.SubmittedAt == nil) != (got.LearnerName == "An") || (got.Score == nil) != (got.LearnerName == "An") {
			t.Errorf("after 50 minutes: %+v", got)
		}
		if got.LearnerName == "Cúc" {
			if *got.DurationSeconds != 45*60 || got.ResumeCode != nil || got.SecondsLeft != nil {
				t.Errorf("submitted: %+v", got)
			}
			b.fail("POST", "/api/manage/attempts/"+got.ID+"/extra-time", `{"minutes":5}`, errSubmitted)
			b.call("DELETE", "/api/manage/attempts/"+got.ID, "", 200, nil)
		}
	}
	if got := b.attempts(id, ""); list.Total != 2 || got.Total != 1 {
		t.Errorf("totals: %d, then %d", list.Total, got.Total)
	}
}

func TestJoinkeys(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	settings := newSettings()
	settings.RequireJoinkey = true
	var saved struct{ ID string }
	b.call("POST", "/api/manage/exams", toJSON(settings), 200, &saved)
	path := "/api/manage/exams/" + saved.ID + "/joinkeys"
	b.fail("POST", path, `{"count":0}`, errInvalidRequest)
	b.fail("POST", path, `{"count":501}`, errInvalidRequest)
	b.call("POST", path, `{"count":3}`, 200, nil)
	var list struct{ Joinkeys []joinkey }
	b.call("GET", path, "", 200, &list)
	if len(list.Joinkeys) != 3 || list.Joinkeys[0].UsedAt != nil {
		t.Fatalf("joinkeys: %+v", list)
	}
	a.browser().start(b.exam(saved.ID).Code, fmt.Sprintf(`{"name":"An","joinkey":%q}`, list.Joinkeys[0].Code))
	b.call("GET", path, "", 200, &list)
	if last := list.Joinkeys[2]; last.UsedAt == nil || *last.UsedBy != "An" {
		t.Errorf("used joinkey: %+v", list)
	}
	a.exec(`insert into public.joinkeys (code, exam_id) select 'K' || n, $1::uuid from generate_series(1, 1990) n`, saved.ID)
	b.fail("POST", path, `{"count":8}`, errTooManyJoinkeys)
}

// Every endpoint refuses guests and Learners, and hides the data of another Lecturer.
func TestManageAccess(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	settings := newSettings()
	var exam struct{ ID string }
	b.call("POST", "/api/manage/exams", toJSON(settings), 200, &exam)
	a.browser().start(b.exam(exam.ID).Code, `{"name":"An"}`)
	attempt := b.attempts(exam.ID, "").Attempts[0].ID

	learner, other := a.browser(), a.browser()
	learner.signIn("learner")
	other.signIn("lecturer")
	parts := `{"title":"A","parts":[` + part(``) + `]}`
	for _, c := range []struct {
		method, path, body string
		foreign            *apiError // nil: shows an empty list
	}{
		{"POST", "/api/banks/" + sampleBank + "/packages/try", parts, errBankNotFound},
		{"POST", "/api/banks/" + sampleBank + "/packages", parts, errBankNotFound},
		{"GET", "/api/packages", "", nil},
		{"GET", "/api/packages/" + samplePackage, "", errPackageNotFound},
		{"GET", "/api/packages/" + samplePackage + "/questions", "", errPackageNotFound},
		{"PUT", "/api/packages/" + samplePackage, parts, errPackageNotFound},
		{"DELETE", "/api/packages/" + samplePackage, "", errPackageNotFound},
		{"GET", "/api/manage/exams", "", nil},
		{"POST", "/api/manage/exams", toJSON(settings), errPackageNotFound},
		{"GET", "/api/manage/exams/" + exam.ID, "", errExamNotFound},
		{"PUT", "/api/manage/exams/" + exam.ID, toJSON(settings), errExamNotFound},
		{"DELETE", "/api/manage/exams/" + exam.ID, "", errExamNotFound},
		{"GET", "/api/manage/exams/" + exam.ID + "/attempts", "", errExamNotFound},
		{"GET", "/api/manage/exams/" + exam.ID + "/joinkeys", "", errExamNotFound},
		{"POST", "/api/manage/exams/" + exam.ID + "/joinkeys", `{"count":1}`, errExamNotFound},
		{"POST", "/api/manage/attempts/" + attempt + "/extra-time", `{"minutes":5}`, errAttemptNotFound},
		{"DELETE", "/api/manage/attempts/" + attempt, "", errAttemptNotFound},
	} {
		a.browser().fail(c.method, c.path, c.body, errNotSignedIn)
		learner.fail(c.method, c.path, c.body, errLecturerOnly)
		if c.foreign != nil {
			other.fail(c.method, c.path, c.body, c.foreign)
		} else if got := other.call(c.method, c.path, c.body, 200, nil); !strings.Contains(got, `:[]`) {
			t.Errorf("%s shows data of another Lecturer: %s", c.path, got)
		}
	}
}
