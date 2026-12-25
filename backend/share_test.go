package main

import (
	"fmt"
	"strings"
	"testing"
)

func TestShareBank(t *testing.T) {
	a := newApp(t)
	owner := a.ownerOfSample()
	friend, stranger := a.browser(), a.browser()
	friendID := friend.signIn("lecturer")
	stranger.signIn("lecturer")
	a.exec(`update public.users set username = 'thay.binh', password_hash = 'x' where id = $1::uuid`, friendID)
	learner := a.browser()
	a.exec(`update public.users set username = 'hoc.sinh', password_hash = 'x' where id = $1::uuid`, learner.signIn("learner"))

	path := "/api/banks/" + sampleBank
	numbers := owner.list(sampleBank, "").numbers()
	var c chapter
	owner.call("POST", path+"/chapters", `{"title":"Hàm số"}`, 200, &c)
	owner.call("PATCH", path+"/questions", fmt.Sprintf(
		`{"questions":[{"number":%d,"chapterId":%q,"level":2,"status":"active"}]}`, numbers[0], c.ID), 200, nil)
	single := fmt.Sprintf("/api/questions/%d", numbers[0])
	mine := friend.newBank("Của Bình")
	copyBody := func(numbers ...int64) string {
		return fmt.Sprintf(`{"from":%q,"numbers":%s}`, sampleBank, strings.ReplaceAll(fmt.Sprint(numbers), " ", ","))
	}
	noAccess := func(b browser) {
		t.Helper()
		b.fail("GET", path+"/questions", "", errBankNotFound)
		b.fail("GET", single, "", errQuestionNotFound)
		if got := b.call("GET", "/api/banks", "", 200, nil); !strings.Contains(got, `"shared":[]`) {
			t.Errorf("shows a shared bank: %s", got)
		}
	}
	noAccess(friend)
	friend.fail("POST", "/api/banks/"+mine+"/copy", copyBody(numbers[0]), errBankNotFound)

	owner.fail("POST", path+"/shares", `{"account":"khong.co"}`, errPersonNotFound)
	owner.fail("POST", path+"/shares", `{"account":"hoc.sinh"}`, errPersonNotFound)
	friend.fail("POST", path+"/shares", `{"account":"thay.binh"}`, errBankNotFound)
	friend.fail("GET", path+"/shares", "", errBankNotFound)
	for range 2 {
		owner.call("POST", path+"/shares", `{"account":" Thay.Binh "}`, 200, nil)
	}
	var shares struct{ People []bankReader }
	owner.call("GET", path+"/shares", "", 200, &shares)
	if len(shares.People) != 1 || shares.People[0].ID != friendID || shares.People[0].Account != "thay.binh" {
		t.Fatalf("shares: %+v", shares)
	}
	noAccess(stranger)
	learner.fail("GET", path+"/questions", "", errLecturerOnly)

	// The friend can read the questions with their answers.
	var banks struct {
		Banks  []bank
		Shared []sharedBank
	}
	friend.call("GET", "/api/banks", "", 200, &banks)
	if len(banks.Banks) != 1 || len(banks.Shared) != 1 || banks.Shared[0].ID != sampleBank || banks.Shared[0].Owner == "" ||
		len(banks.Shared[0].Chapters) == 0 {
		t.Errorf("banks: %+v", banks)
	}
	owner.call("GET", "/api/banks", "", 200, &banks)
	if len(banks.Shared) != 0 {
		t.Errorf("the owner sees their own bank as shared: %+v", banks)
	}
	var read struct {
		editedQuestion
		Shared bool
	}
	friend.call("GET", single, "", 200, &read)
	if !read.Shared || len(read.Answer) == 0 {
		t.Errorf("shared question: %+v", read)
	}
	owner.call("GET", single, "", 200, &read)
	if read.Shared {
		t.Error("the owner should be able to edit")
	}

	// They cannot change anything, nor use the bank directly.
	parts := `{"title":"A","parts":[` + part(``) + `]}`
	change := fmt.Sprintf(`{"questions":[{"number":%d,"chapterId":null,"level":1,"status":"archived"}]}`, numbers[0])
	for _, c := range []struct {
		method, path, body string
		want               *apiError
	}{
		{"PUT", path, `{"title":"X","chapters":[],"removed":[]}`, errBankNotFound},
		{"POST", path + "/chapters", `{"title":"X"}`, errBankNotFound},
		{"POST", path + "/questions", questionBody("X", "draft", ""), errBankNotFound},
		{"PATCH", path + "/questions", change, errBankNotFound},
		{"PATCH", "/api/banks/" + mine + "/questions", change, errQuestionNotFound},
		{"POST", path + "/import", `{"status":"draft","blocks":[{"questions":[` + questionBody("X", "draft", "") + `]}]}`, errBankNotFound},
		{"PUT", single, questionBody("X", "draft", ""), errQuestionNotFound},
		{"DELETE", single, "", errQuestionNotFound},
		{"POST", path + "/packages/try", parts, errBankNotFound},
		{"POST", path + "/packages", parts, errBankNotFound},
		{"GET", "/api/packages/" + samplePackage, "", errPackageNotFound},
		{"POST", path + "/copy", copyBody(numbers[0]), errBankNotFound},
		{"DELETE", path + "/shares/" + owner.text(`select owner_id::text from public.banks where id = $1::uuid`, sampleBank), "", errBankNotFound},
	} {
		friend.fail(c.method, c.path, c.body, c.want)
	}

	// Copies keep the chapter, the answer and whole groups, and are made once.
	var grouped int64
	for _, q := range owner.list(sampleBank, "").Questions {
		if q.GroupID != nil {
			grouped = q.Number
		}
	}
	var copied copiedQuestions
	friend.call("POST", "/api/banks/"+mine+"/copy", copyBody(numbers[0], grouped), 200, &copied)
	if copied != (copiedQuestions{Copied: 4}) {
		t.Fatalf("copied: %+v", copied)
	}
	friend.call("POST", "/api/banks/"+mine+"/copy", copyBody(numbers[0], grouped, numbers[1]), 200, &copied)
	if copied != (copiedQuestions{Copied: 1, Skipped: 4}) {
		t.Fatalf("copied again: %+v", copied)
	}
	list := friend.list(mine, "")
	if list.Total != 5 || len(list.Groups) != 1 {
		t.Fatalf("copies: %+v", list)
	}
	original := owner.question(numbers[0])
	found := false
	for _, number := range list.numbers() {
		q := friend.question(number)
		if q.Prompt == original.Prompt {
			found = string(q.Answer) == string(original.Answer) && q.Explanation == original.Explanation &&
				q.Status == original.Status && *q.Level == 2 && q.ChapterID != nil && *q.ChapterID != c.ID
			q.Prompt = "Đã sửa"
			friend.save(q)
		}
	}
	if !found || owner.question(numbers[0]).Prompt != original.Prompt {
		t.Error("the copy differs from the original, or editing it changed the original")
	}

	// Archived questions are not shared.
	owner.call("PATCH", path+"/questions", change, 200, nil)
	friend.fail("GET", single, "", errQuestionNotFound)
	friend.fail("POST", "/api/banks/"+mine+"/copy", copyBody(numbers[0]), errQuestionNotFound)
	if got := friend.list(sampleBank, "status=archived"); got.Total != 0 {
		t.Errorf("archived questions: %+v", got)
	}
	if got := owner.list(sampleBank, "status=archived"); got.Total != 1 {
		t.Errorf("archived questions of the owner: %+v", got)
	}

	// Losing the role ends the access at once.
	a.exec(`update public.users set role = 'learner' where id = $1::uuid`, friendID)
	for _, url := range []string{"/api/banks", path + "/questions", fmt.Sprintf("/api/questions/%d", numbers[1])} {
		friend.fail("GET", url, "", errLecturerOnly)
	}
	friend.fail("POST", "/api/banks/"+mine+"/copy", copyBody(numbers[1]), errLecturerOnly)
	a.exec(`update public.users set role = 'lecturer' where id = $1::uuid`, friendID)

	// Both sides can end it. The copies stay.
	stranger.fail("DELETE", path+"/shares/"+friendID, "", errBankNotFound)
	owner.call("DELETE", path+"/shares/"+friendID, "", 200, nil)
	noAccess(friend)
	owner.call("POST", path+"/shares", `{"account":"thay.binh"}`, 200, nil)
	friend.call("DELETE", path+"/shares/me", "", 200, nil)
	noAccess(friend)
	if friend.list(mine, "").Total != 5 {
		t.Error("the copies should stay")
	}
}
