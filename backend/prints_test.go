package main

import (
	"math"
	"reflect"
	"slices"
	"testing"
)

func TestPrints(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	var pkg, exam struct{ ID string }
	b.call("POST", "/api/banks/"+sampleBank+"/packages", `{"title":"In","parts":[
		{"draw":"split","drawCount":5,"points":1},{"draw":"random","groupSize":3,"drawCount":1,"points":2}]}`, 200, &pkg)
	settings, ten := newSettings(), 10.0
	settings.PackageID, settings.TotalPoints = pkg.ID, &ten
	b.call("POST", "/api/manage/exams", toJSON(settings), 200, &exam)
	path := "/api/manage/exams/" + exam.ID + "/prints"

	b.fail("POST", path, `{"versions":0}`, errInvalidRequest)
	b.fail("POST", path, `{"versions":25,"shuffleQuestions":true}`, errInvalidRequest)
	b.fail("POST", path, `{"versions":2}`, errInvalidRequest)
	var made struct{ ID string }
	b.call("POST", path, `{"versions":4,"shuffleQuestions":true,"shuffleOptions":true}`, 200, &made)
	var paper printedPaper
	stored := b.call("GET", "/api/manage/prints/"+made.ID, "", 200, &paper)

	total := 0.0
	for _, q := range paper.Questions {
		total += q.Points
		if len(q.Key) == 0 || q.Prompt == "" {
			t.Errorf("question without text or key: %+v", q)
		}
	}
	if len(paper.Questions) != 8 || len(paper.Groups) != 1 || math.Abs(total-10) > 1e-9 {
		t.Fatalf("paper: %d questions, %d groups, %v points", len(paper.Questions), len(paper.Groups), total)
	}
	for i, v := range paper.Versions {
		if want := []string{"101", "102", "103", "104"}[i]; v.Code != want {
			t.Errorf("code %q, want %q", v.Code, want)
		}
		var order []int
		for _, place := range v.Questions {
			order = append(order, place.Question)
			q := paper.Questions[place.Question]
			if q.Type == "numeric" && place.Options != nil {
				t.Errorf("options of a numeric question: %v", place.Options)
			}
		}
		// The second part stays last, and its group is whole and in order.
		if !slices.Equal(order[5:], []int{5, 6, 7}) || !slices.Equal(slices.Sorted(slices.Values(order)), []int{0, 1, 2, 3, 4, 5, 6, 7}) {
			t.Errorf("version %s: %v", v.Code, order)
		}
		for _, other := range paper.Versions[:i] {
			if reflect.DeepEqual(v.Questions, other.Questions) {
				t.Errorf("versions %s and %s are the same", v.Code, other.Code)
			}
		}
	}
	if n := a.text(`select count(*)::text from public.attempts`); n != "0" {
		t.Errorf("printing made %s attempts", n)
	}

	// The sheets already handed out keep their questions and answers.
	q := b.question(paper.Questions[0].Number)
	q.Prompt = "Đã sửa"
	b.save(q)
	if got := b.call("GET", "/api/manage/prints/"+made.ID, "", 200, nil); got != stored {
		t.Error("editing a question changed a printed paper")
	}

	b.call("POST", path, `{"versions":1}`, 200, &made)
	b.call("GET", "/api/manage/prints/"+made.ID, "", 200, &paper)
	for i, place := range paper.Versions[0].Questions {
		if place.Question != i || place.Options != nil {
			t.Errorf("not shuffled, but question %d is %+v", i, place)
		}
	}
	var list struct {
		Prints []struct {
			ID            string
			QuestionCount int
			Codes         []string
		}
	}
	b.call("GET", path, "", 200, &list)
	if len(list.Prints) != 2 || !slices.Equal(list.Prints[0].Codes, []string{"201"}) || list.Prints[1].QuestionCount != 8 {
		t.Errorf("list: %+v", list)
	}

	other, learner := a.browser(), a.browser()
	other.signIn("lecturer")
	learner.signIn("learner")
	for _, c := range []struct {
		method, path string
		want         *apiError
	}{
		{"GET", path, errExamNotFound}, {"POST", path, errExamNotFound},
		{"GET", "/api/manage/prints/" + made.ID, errPrintNotFound}, {"DELETE", "/api/manage/prints/" + made.ID, errPrintNotFound},
	} {
		a.browser().fail(c.method, c.path, `{"versions":1}`, errNotSignedIn)
		learner.fail(c.method, c.path, `{"versions":1}`, errLecturerOnly)
		other.fail(c.method, c.path, `{"versions":1}`, c.want)
	}
	b.call("DELETE", "/api/manage/prints/"+made.ID, "", 200, nil)
	b.fail("GET", "/api/manage/prints/"+made.ID, "", errPrintNotFound)
	b.call("POST", path, `{"versions":1}`, 200, &made)
	b.call("GET", "/api/manage/prints/"+made.ID, "", 200, &paper)
	if code := paper.Versions[0].Code; code != "301" {
		t.Errorf("code %s after deleting set 2, want 301", code)
	}

	b.call("PUT", "/api/packages/"+pkg.ID, `{"title":"In","parts":[{"draw":"split","drawCount":99,"points":1}]}`, 200, nil)
	b.fail("POST", path, `{"versions":1}`, errCannotPrint)
	a.exec(`insert into public.printed_papers (exam_id, number, paper) select $1::uuid, n, '{}' from generate_series(5, 23) n`, exam.ID)
	b.fail("POST", path, `{"versions":1}`, errTooManyPrints)
}

// The screen copies a test by sending its settings back as a new one.
func TestCopyExam(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	settings, key := newSettings(), "Lớp 9A"
	settings.Scoring, settings.Safekey = "free", &key
	settings.Points = []examPoints{{b.list(sampleBank, "").numbers()[0], 2.5}}
	var first, second struct{ ID string }
	b.call("POST", "/api/manage/exams", toJSON(settings), 200, &first)
	a.exec(`update public.exams set hidden_reason = 'x', access = 'private' where id = $1::uuid`, first.ID)
	b.call("POST", "/api/manage/exams", b.call("GET", "/api/manage/exams/"+first.ID, "", 200, nil), 200, &second)
	x, y := b.exam(first.ID), b.exam(second.ID)
	if first.ID == second.ID || x.Code == y.Code || toJSON(x.examSettings) != toJSON(y.examSettings) || !slices.Equal(x.Points, y.Points) || len(y.Points) != 1 {
		t.Errorf("copy: %+v\nof %+v", y, x)
	}
}

func TestPrintMoreTypes(t *testing.T) {
	a := newApp(t)
	b, friend := a.browser(), a.browser()
	b.signIn("lecturer")
	bankID := a.onlyQuestions(b,
		typedBody("fill_blank", "active", twoBlanks, blankContent, blankAnswer),
		typedBody("matching", "active", "Nối", matchContent, matchAnswer),
		typedBody("ordering", "active", "Xếp", orderContent, orderAnswer),
		typedBody("essay", "active", "Tả cây", `{}`, `{}`))
	path := "/api/manage/exams/" + a.text(`select id::text from public.exams where code = $1`, mixedCode) + "/prints"
	var made struct{ ID string }
	b.call("POST", path, `{"versions":6,"shuffleOptions":true}`, 200, &made)
	var paper printedPaper
	b.call("GET", "/api/manage/prints/"+made.ID, "", 200, &paper)
	for _, v := range paper.Versions {
		for i, want := range [][]string{nil, {"r1", "r5", "r9"}, {"i3", "i5", "i7"}, nil} {
			if got := slices.Sorted(slices.Values(v.Questions[i].Options)); !slices.Equal(got, want) {
				t.Errorf("version %s, question %d: options %v, want %v", v.Code, i, got, want)
			}
		}
	}
	for i, q := range paper.Questions {
		if len(q.Key) < 5 && q.Type != "essay" {
			t.Errorf("question %d has no key: %s", i, q.Key)
		}
	}

	// These types can also be copied out of a shared bank.
	a.exec(`insert into public.bank_shares (bank_id, user_id) values ($1::uuid, $2::uuid)`, bankID, friend.signIn("lecturer"))
	mine := friend.newBank("Bản chép")
	var copied copiedQuestions
	numbers := b.list(bankID, "").numbers()
	friend.call("POST", "/api/banks/"+mine+"/copy", toJSON(map[string]any{"from": bankID, "numbers": numbers}), 200, &copied)
	list := friend.list(mine, "")
	if copied.Copied != 4 || list.Total != 4 {
		t.Fatalf("copied %+v, listed %d", copied, list.Total)
	}
	for i, number := range list.numbers() {
		x, y := b.question(numbers[i]), friend.question(number)
		if x.Type != y.Type || string(x.Content) != string(y.Content) || string(x.Answer) != string(y.Answer) {
			t.Errorf("copy: %+v\nof %+v", y, x)
		}
	}
}
