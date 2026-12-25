package main

import (
	"context"
	"strings"
	"testing"
)

func (a app) admin() (b browser, id string) {
	a.Helper()
	b = a.browser()
	id = b.signIn("learner")
	if err := setAdmin(context.Background(), a.db, *b.me().Email, true); err != nil {
		a.Fatal(err)
	}
	return b, id
}

// found returns the names or titles in one of the administrator's lists.
func (b browser) found(path string) string {
	b.Helper()
	var list struct {
		Users []listedUser
		Exams []reviewedExam
		Total int
	}
	b.call("GET", path, "", 200, &list)
	var names []string
	for _, u := range list.Users {
		names = append(names, u.Name)
	}
	for _, e := range list.Exams {
		names = append(names, e.Title)
	}
	if list.Total != len(names) {
		b.Errorf("%s: total %d for %q", path, list.Total, names)
	}
	return strings.Join(names, ",")
}

func TestSetAdmin(t *testing.T) {
	a := newApp(t)
	ctx := context.Background()
	b := a.browser()
	b.call("POST", "/api/register", `{"username":"nha","password":"mật khẩu 1"}`, 200, nil)
	b.call("PUT", "/api/me", `{"name":"Nha","role":"lecturer","email":"nha@x.vn"}`, 200, nil)
	for _, account := range []string{"", "ai", "nha@x.vn"} { // the address is not confirmed
		if setAdmin(ctx, a.db, account, true) == nil {
			t.Errorf("%q became an administrator", account)
		}
	}
	if b.me().Admin {
		t.Fatal("administrator too early")
	}
	if err := setAdmin(ctx, a.db, " NHA ", true); err != nil {
		t.Fatal(err)
	}
	if me := b.me(); !me.Admin || me.Role != "lecturer" || me.LecturerRequest != nil {
		t.Errorf("me: %+v", me)
	}
	if err := setAdmin(ctx, a.db, "nha", false); err != nil {
		t.Fatal(err)
	}
	b.fail("GET", "/api/admin/users?show=pending", "", errAdminOnly)
	b.call("GET", "/api/banks", "", 200, nil)

	// One address on two Google accounts does not say which one is meant.
	one, two := a.browser(), a.browser()
	one.signIn("learner")
	two.signIn("learner")
	a.exec(`update public.users set email = 'chung@x.vn' where id <> (select id from public.users where username = 'nha')`)
	if setAdmin(ctx, a.db, "chung@x.vn", true) == nil || one.me().Admin || two.me().Admin {
		t.Error("an ambiguous email made somebody an administrator")
	}
}

func TestAdminOnly(t *testing.T) {
	a := newApp(t)
	guest, lecturer := a.browser(), a.browser()
	id := lecturer.signIn("lecturer")
	for _, call := range [][3]string{
		{"GET", "/api/admin/users?show=pending"},
		{"PUT", "/api/admin/users/" + id + "/lecturer", `{"approved":true}`},
		{"GET", "/api/admin/exams?show=public"},
		{"GET", "/api/admin/exams/" + id},
		{"PUT", "/api/admin/exams/" + id, `{"hiddenReason":"x"}`},
	} {
		guest.fail(call[0], call[1], call[2], errNotSignedIn)
		lecturer.fail(call[0], call[1], call[2], errAdminOnly)
	}
}

func TestApproveLecturer(t *testing.T) {
	a := newApp(t)
	admin, adminID := a.admin()
	b := a.browser()
	id := b.signIn("learner")
	decision := "/api/admin/users/" + id + "/lecturer"
	const approve, refuse = `{"approved":true}`, `{"approved":false}`
	profile := func(role string) {
		t.Helper()
		b.call("PUT", "/api/me", `{"name":"Cô An","role":"`+role+`","email":"`+*b.me().Email+`"}`, 200, nil)
	}
	status := func(role, request string) {
		t.Helper()
		if me := b.me(); me.Role != role || deref(me.LecturerRequest) != request {
			t.Fatalf("me: %+v, want %s %q", me, role, request)
		}
	}

	admin.fail("PUT", decision, approve, errUserChanged) // did not ask
	admin.fail("PUT", decision, refuse, errUserChanged)
	admin.fail("PUT", decision, `{}`, errInvalidRequest)
	admin.fail("GET", "/api/admin/users?show=learner", "", errInvalidRequest)
	profile("lecturer")
	status("learner", "pending")
	b.fail("GET", "/api/banks", "", errLecturerOnly)
	profile("learner") // changed their mind
	status("learner", "")
	profile("lecturer")
	if got := admin.found("/api/admin/users?show=pending&q=c%C3%94%20an"); got != "Cô An" {
		t.Errorf("pending: %q", got)
	}
	admin.call("PUT", decision, approve, 200, nil)
	status("lecturer", "")
	admin.fail("PUT", decision, approve, errUserChanged)
	b.fail("PUT", "/api/me", `{"name":"Cô An","role":"learner","email":"`+*b.me().Email+`"}`, errInvalidRequest)
	b.call("GET", "/api/banks", "", 200, nil)
	if got := admin.found("/api/admin/users?show=lecturer&q=c%C3%B4%20an"); got != "Cô An" {
		t.Errorf("lecturers: %q", got)
	}

	// Losing the role closes the tests, and asking again changes nothing.
	a.exec(`update public.exams set owner_id = $1::uuid`, id)
	guest := a.browser()
	guest.call("GET", "/api/exams/EX-MAUTHU234567", "", 200, nil)
	admin.call("PUT", decision, refuse, 200, nil)
	status("learner", "rejected")
	b.fail("GET", "/api/banks", "", errLecturerOnly)
	guest.fail("GET", "/api/exams/EX-MAUTHU234567", "", errNotFound)
	profile("lecturer")
	status("learner", "rejected")
	if got := admin.found("/api/admin/users?show=rejected"); got != "Cô An" {
		t.Errorf("rejected: %q", got)
	}
	admin.call("PUT", decision, approve, 200, nil)
	status("lecturer", "")

	admin.fail("PUT", "/api/admin/users/"+adminID+"/lecturer", refuse, errUserChanged)
}

func TestHideExam(t *testing.T) {
	a := newApp(t)
	admin, _ := a.admin()
	owner := a.ownerOfSample()
	var created struct{ ID string }
	owner.call("POST", "/api/manage/exams", toJSON(newSettings()), 200, &created)
	code := owner.exam(created.ID).Code
	path, own := "/api/admin/exams/"+created.ID, "/api/manage/exams/"+created.ID

	if got := admin.found("/api/admin/exams?show=restricted&q=" + code); got != "Giữa kỳ" {
		t.Errorf("restricted: %q", got)
	}
	var review struct {
		Title     string
		Questions []struct {
			Prompt string
			Texts  []string
		}
	}
	admin.call("GET", path, "", 200, &review)
	if len(review.Questions) == 0 || review.Questions[0].Prompt == "" || len(review.Questions[0].Texts) < 2 {
		t.Errorf("review: %+v", review)
	}

	learner := a.browser()
	learner.start(code, `{"name":"Bình"}`)
	admin.fail("PUT", path, `{"hiddenReason":"  "}`, errInvalidRequest)
	admin.call("PUT", path, `{"hiddenReason":" Nội dung xấu "}`, 200, nil)
	a.browser().fail("GET", "/api/exams/"+code, "", errNotFound)
	a.browser().fail("POST", "/api/exams/"+code+"/attempts", `{"name":"An"}`, errNotFound)
	learner.call("GET", "/api/exams/"+code, "", 200, nil) // like a private test, a running attempt goes on
	if got := admin.found("/api/admin/exams?show=hidden"); got != "Giữa kỳ" {
		t.Errorf("hidden: %q", got)
	}
	if e := owner.exam(created.ID); e.Access != "private" || deref(e.HiddenReason) != "Nội dung xấu" {
		t.Errorf("the owner sees %q, %q", e.Access, deref(e.HiddenReason))
	}

	settings := newSettings()
	owner.fail("PUT", own, toJSON(settings), errExamHidden)
	settings.Access = "private"
	owner.call("PUT", own, toJSON(settings), 200, nil)
	admin.call("PUT", path, `{"hiddenReason":null}`, 200, nil)
	settings.Access = "public"

	// Now it is only private, so it is not shown to administrators.
	admin.fail("GET", path, "", errExamNotFound)
	admin.fail("PUT", path, `{"hiddenReason":"x"}`, errExamNotFound)
	owner.call("PUT", own, toJSON(settings), 200, nil)
	a.browser().call("GET", "/api/exams/"+code, "", 200, nil)
}
