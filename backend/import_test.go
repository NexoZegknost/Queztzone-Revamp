package main

import (
	"fmt"
	"slices"
	"strings"
	"testing"
)

func TestImport(t *testing.T) {
	a := newApp(t)
	b := a.browser()
	b.signIn("lecturer")
	bankID := b.newBank("Toán")
	path := "/api/banks/" + bankID + "/import"
	b.call("POST", "/api/banks/"+bankID+"/chapters", `{"title":"Hàm số"}`, 200, nil)
	b.call("POST", "/api/banks/"+bankID+"/questions", questionBody("Đã có ![hình](/images/x)", "active", ""), 200, nil)
	existing := b.list(bankID, "").numbers()[0]

	question := func(prompt, more string) string { return questionBody(prompt, "", more) }
	single := func(chapter, prompt, more string) string {
		return fmt.Sprintf(`{"chapter":%q,"questions":[%s]}`, chapter, question(prompt, more))
	}
	send := func(dryRun bool, status string, blocks ...string) (result importResult) {
		t.Helper()
		b.call("POST", path, fmt.Sprintf(`{"dryRun":%t,"status":%q,"blocks":[%s]}`, dryRun, status,
			strings.Join(blocks, ",")), 200, &result)
		return result
	}

	blocks := []string{
		single(" hàm số ", "Một", `,"level":2`),
		`{"chapter":"Thống kê","level":3,"group":"Bảng điểm","questions":[` + question("Hai", "") + `,` + question("Ba", `,"level":5`) + `]}`,
		single("thống kê", "Bốn", ""),
	}

	// A dry run reports everything and writes nothing.
	result := send(true, "active", append(blocks, single("", " Đã có ![](assets/a.png)", ""), single("", "Một", ""), single("", " ", ""))...)
	if !slices.Equal(result.NewChapters, []string{"Thống kê"}) || result.Imported || len(result.Questions) != 7 {
		t.Fatalf("dry run: %+v", result)
	}
	if q := result.Questions; q[3].Error != nil || q[3].Duplicate != nil || q[4].Duplicate == nil || *q[4].Duplicate != existing ||
		q[5].Duplicate == nil || *q[5].Duplicate != 0 || q[6].Error == nil || *q[6].Error != errIncomplete.Message {
		t.Errorf("dry run questions: %+v", q)
	}

	// One bad question, unexpected duplicate or picture of somebody else keeps all of them out.
	other := a.browser()
	other.signIn("lecturer")
	var theirs, mine struct{ Path string }
	other.call("POST", "/api/images", jpegOf(1, 1), 200, &theirs)
	b.call("POST", "/api/images", jpegOf(1, 1), 200, &mine)
	for _, bad := range []string{
		single("Mới", " ", ""),
		single("Mới", "Đã có ![]("+mine.Path+")", ""),
		single("Mới", "![]("+theirs.Path+")", ""),
		single("Mới", "![](https://example.com"+mine.Path+")", ""),
		single("Mới", "![](assets/a.png)", ""),
	} {
		if result := send(false, "active", blocks[0], bad); result.Imported {
			t.Errorf("imported %s", bad)
		}
	}
	if list := b.list(bankID, ""); list.Total != 1 {
		t.Fatalf("after refused imports: %+v", list)
	}

	picture := single("", "Đã có ![]("+mine.Path+")", `,"allowDuplicate":true`)
	if result := send(false, "active", append(blocks, picture)...); !result.Imported {
		t.Fatalf("import: %+v", result)
	}
	list := b.list(bankID, "")
	var prompts []string
	for _, q := range list.Questions[1:] {
		prompts = append(prompts, q.Prompt)
	}
	if !slices.Equal(prompts, []string{"Một", "Hai", "Ba", "Bốn", "Đã có ![](" + mine.Path + ")"}) {
		t.Errorf("order: %q", prompts)
	}
	q := b.question(list.Questions[3].Number)
	if q.Group == nil || q.Group.Prompt != "Bảng điểm" || *q.Group.Level != 3 || *q.Level != 5 || len(q.Siblings) != 2 ||
		q.Status != "active" || *q.Group.ChapterID != *list.Questions[4].ChapterID || !strings.Contains(string(q.Answer), "x2") {
		t.Errorf("grouped question: %+v", q)
	}
	var banks struct{ Banks []bank }
	b.call("GET", "/api/banks", "", 200, &banks)
	if len(banks.Banks[0].Chapters) != 2 {
		t.Errorf("chapters: %+v", banks.Banks[0].Chapters)
	}

	// The answer to the first request was lost, so the browser sends it again.
	if result := send(false, "active", blocks...); result.Imported || *result.Questions[0].Duplicate != list.Questions[1].Number {
		t.Errorf("second import: %+v", result)
	}

	wrap := func(blocks string) string { return `{"dryRun":true,"status":"draft","blocks":[` + blocks + `]}` }
	many := strings.Repeat(blocks[0]+",", maxImportQuestions) + blocks[0]
	b.fail("POST", path, wrap(many), errTooManyQuestions)
	b.fail("POST", path, wrap(single("", strings.Repeat("x", maxImportBytes), "")), errTooManyQuestions)
	b.fail("POST", path, wrap(single(strings.Repeat("x", 201), "x", "")), errInvalidTitle)
	for _, bad := range []string{
		``,
		`{"questions":[]}`,
		`{"questions":[` + question("a", "") + `,` + question("b", "") + `]}`,
		single("", "a", `,"level":99999`),
		single("", "\\u0000", ""),
	} {
		b.fail("POST", path, wrap(bad), errInvalidRequest)
	}
	other.fail("POST", path, wrap(blocks[0]), errBankNotFound)
	a.browser().fail("POST", path, wrap(blocks[0]), errNotSignedIn)

	// A full request, to see that it stays fast.
	full := make([]string, maxImportQuestions)
	for i := range full {
		full[i] = single("", fmt.Sprintf("Câu %d", i), "")
	}
	if result := send(false, "draft", full...); !result.Imported {
		t.Errorf("full import refused")
	}
}
