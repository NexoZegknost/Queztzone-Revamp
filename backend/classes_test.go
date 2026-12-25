package main

import (
	"strings"
	"testing"
)

type ownClass struct {
	Code    string
	Open    bool
	Members []classMember
	Exams   []classExam
	Results []classResult
}

func (b browser) ownClass(id string) (c ownClass) {
	b.Helper()
	b.call("GET", "/api/manage/classes/"+id, "", 200, &c)
	return c
}

func (b browser) newClass(title string) (id string) {
	b.Helper()
	var created struct{ ID string }
	b.call("POST", "/api/manage/classes", toJSON(map[string]string{"title": title}), 200, &created)
	return created.ID
}

func (b browser) classes() []joinedClass {
	b.Helper()
	var list struct{ Classes []joinedClass }
	b.call("GET", "/api/classes", "", 200, &list)
	return list.Classes
}

func (b browser) join(code string) {
	b.Helper()
	b.call("POST", "/api/classes", toJSON(map[string]string{"code": code}), 200, nil)
}

func TestClasses(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	id := b.newClass(" 12A1 ")
	path := "/api/manage/classes/" + id
	code := b.ownClass(id).Code

	// The home page takes the code in any spelling, and everyone with it sees which class it is.
	var found struct{ Kind, ClassCode string }
	guest := a.browser()
	guest.call("POST", "/api/codes", `{"code":"`+strings.ToLower(strings.ReplaceAll(code, "-", " "))+`"}`, 200, &found)
	if found.Kind != "class" || found.ClassCode != code {
		t.Fatalf("code: %+v", found)
	}
	var shown struct {
		Title, Owner     string
		Joined, SignedIn bool
	}
	guest.call("GET", "/api/classes/"+code, "", 200, &shown)
	if shown.Title != "12A1" || shown.Owner == "" || shown.Joined || shown.SignedIn {
		t.Fatalf("class: %+v", shown)
	}
	guest.fail("POST", "/api/classes", `{"code":"`+code+`"}`, errNotSignedIn)
	guest.fail("GET", "/api/classes", "", errNotSignedIn)
	b.fail("POST", "/api/classes", `{"code":"`+code+`"}`, errOwnClass)

	an := a.browser()
	anID := an.signIn("learner")
	an.fail("POST", "/api/classes", `{"code":"LH-AAAAAAAA"}`, errClassNotFound)
	an.join(code)
	an.join(code) // again is fine
	binh := a.browser()
	binh.signIn("learner")
	binh.join(code)

	// A private test is assigned but hidden.
	exam := a.text(`select id::text from public.exams where code = $1`, sampleCode)
	paper := a.text(`select id::text from public.exams where code = $1`, paperCode)
	a.exec(`update public.exams set access = 'private' where id = $1::uuid`, paper)
	b.call("POST", path+"/exams", toJSON(map[string]any{"examIds": []string{exam, paper, exam}}), 200, nil)
	b.call("POST", path+"/exams", toJSON(map[string]any{"examIds": []string{exam}}), 200, nil)
	if c := an.classes(); len(c) != 1 || len(c[0].Exams) != 1 || c[0].Exams[0].Code != sampleCode || c[0].Exams[0].Submitted != 0 {
		t.Fatalf("assigned: %+v", c)
	}

	// The best attempt counts. A guest attempt does not.
	an.take(sampleCode)
	an.take(sampleCode)
	guest.take(sampleCode)
	a.exec(`update public.attempts set score = 4 where id = (select id from public.attempts where learner_id = $1::uuid
		order by started_at limit 1)`, anID)
	binh.start(sampleCode, `{}`)
	c := b.ownClass(id)
	if len(c.Members) != 2 || len(c.Exams) != 2 || len(c.Results) != 2 {
		t.Fatalf("overview: %+v", c)
	}
	for _, r := range c.Results {
		if r.MemberID == anID && (r.Submitted != 2 || r.Running || *r.Score != 4 || *r.MaxScore != 10) ||
			r.MemberID != anID && (r.Submitted != 0 || !r.Running || r.Score != nil) {
			t.Errorf("result: %+v", r)
		}
	}
	if e := an.classes()[0].Exams[0]; e.Submitted != 2 || *e.Score != 4 {
		t.Errorf("own result: %+v", e)
	}

	// Learners do not see a hidden score. An essay that waits for a grade has none.
	a.exec(`update public.exams set closes_at = now() + interval '1 day', show_answers = 'never', show_score = 'after_close'
		where id = $1::uuid`, exam)
	if e := an.classes()[0].Exams[0]; e.Submitted != 2 || e.Score != nil || e.MaxScore != nil {
		t.Errorf("hidden score: %+v", e)
	}

	// A closed class keeps its members and takes no new ones. A new code replaces the old one.
	b.call("PUT", path, `{"title":"12A2","open":false}`, 200, nil)
	chi := a.browser()
	chi.signIn("learner")
	chi.fail("POST", "/api/classes", `{"code":"`+code+`"}`, errClassNotFound)
	an.call("GET", "/api/classes/"+code, "", 200, &shown)
	if !shown.Joined || shown.Title != "12A2" {
		t.Errorf("closed class: %+v", shown)
	}
	b.call("PUT", path, `{"title":"12A2","open":true,"newCode":true}`, 200, nil)
	chi.fail("GET", "/api/classes/"+code, "", errClassNotFound)
	chi.join(b.ownClass(id).Code)
	chi.call("DELETE", "/api/classes/"+id, "", 200, nil)
	b.call("DELETE", path+"/members/"+anID, "", 200, nil)
	if c := b.ownClass(id); len(c.Members) != 1 || len(c.Results) != 1 || len(an.classes()) != 0 {
		t.Errorf("after leaving: %+v", c)
	}
	b.call("DELETE", path+"/exams/"+paper, "", 200, nil)
	b.call("DELETE", path, "", 200, nil)
	b.fail("GET", path, "", errClassNotFound)
	if a.text(`select count(*)::text from public.attempts where learner_id = $1::uuid`, anID) != "2" {
		t.Error("deleting a class deleted attempts")
	}
}

func TestClassJoinkey(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	id := b.newClass("12A1")
	b.call("POST", "/api/manage/classes/"+id+"/exams", toJSON(map[string]any{
		"examIds": []string{a.text(`select id::text from public.exams where code = $1`, sampleCode)}}), 200, nil)
	a.exec(`update public.exams set require_joinkey = true where code = $1`, sampleCode)
	needs := func(b browser) bool {
		t.Helper()
		var e examInfo
		b.call("GET", "/api/exams/"+sampleCode, "", 200, &e)
		return e.NeedsJoinkey
	}
	start := "/api/exams/" + sampleCode + "/attempts"

	an := a.browser()
	an.signIn("learner")
	if !needs(an) {
		t.Fatal("no joinkey needed outside the class")
	}
	an.fail("POST", start, `{}`, errWrongJoinkey)
	an.join(b.ownClass(id).Code)
	if needs(an) {
		t.Fatal("a member needs a joinkey")
	}
	an.take(sampleCode)
	if !needs(an) {
		t.Fatal("a second attempt needs no joinkey")
	}
	an.fail("POST", start, `{}`, errWrongJoinkey)
	a.browser().fail("POST", start, `{"name":"An"}`, errWrongJoinkey)
}

func TestClassAccess(t *testing.T) {
	a := newApp(t)
	b := a.ownerOfSample()
	id := b.newClass("12A1")
	exam := a.text(`select id::text from public.exams where code = $1`, sampleCode)
	other := a.browser()
	otherID := other.signIn("lecturer")
	learner := a.browser()
	learner.signIn("learner")
	path := "/api/manage/classes/" + id
	for _, c := range []struct{ method, path, body string }{
		{"GET", path, ""},
		{"PUT", path, `{"title":"x"}`},
		{"DELETE", path, ""},
		{"POST", path + "/exams", `{"examIds":["` + exam + `"]}`},
		{"DELETE", path + "/exams/" + exam, ""},
		{"DELETE", path + "/members/" + otherID, ""},
	} {
		other.fail(c.method, c.path, c.body, errClassNotFound)
		learner.fail(c.method, c.path, c.body, errLecturerOnly)
		a.browser().fail(c.method, c.path, c.body, errNotSignedIn)
	}
	// Nor can a Lecturer assign the test of another one.
	own := other.newClass("Lớp khác")
	other.fail("POST", "/api/manage/classes/"+own+"/exams", `{"examIds":["`+exam+`"]}`, errExamNotFound)

	a.exec(`insert into public.users (google_sub, email, name)
		select 'full' || n, 'full' || n || '@example.com', 'An' from generate_series(1, 500) n`)
	a.exec(`insert into public.class_members (class_id, user_id)
		select $1::uuid, id from public.users where google_sub like 'full%'`, id)
	learner.fail("POST", "/api/classes", `{"code":"`+b.ownClass(id).Code+`"}`, errClassFull)
}
