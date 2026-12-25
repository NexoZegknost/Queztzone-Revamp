package main

import "testing"

func TestScoreMultipleChoice(t *testing.T) {
	q := answeredQuestion{kind: "multiple_choice", key: answerKey{Correct: []string{"b", "a"}}, points: 2, penalty: 0.5}
	for _, tc := range []struct {
		name     string
		selected []string
		want     float64
	}{
		{"right in any order", []string{"a", "b"}, 2},
		{"repeated choice", []string{"a", "b", "a"}, 2},
		{"missing one", []string{"a"}, -0.5},
		{"one too many", []string{"a", "b", "c"}, -0.5},
		{"blank", nil, 0},
	} {
		q.answer = &answer{Selected: tc.selected}
		if got, err := q.score(); err != nil || got != tc.want {
			t.Errorf("%s: got %v, %v, want %v", tc.name, got, err, tc.want)
		}
	}
	q.answer = nil
	if got, err := q.score(); got != 0 || err != nil {
		t.Errorf("no answer: got %v, %v", got, err)
	}
	if got := totalScore(1, 3, 10); got != 3.33 {
		t.Errorf("total: got %v", got)
	}
	if got := totalScore(-0.25, 1, 10); got != -2.5 {
		t.Errorf("negative total: got %v", got)
	}
}

func TestScoreTrueFalse(t *testing.T) {
	ids := []string{"a", "b", "c", "d"}
	for right, want := range [][2]float64{{0, 0}, {0.5, 0.2}, {1, 0.5}, {1.5, 1}, {2, 2}} { // even, THPT 2025
		key, given := map[string]bool{}, map[string]bool{}
		for i, id := range ids {
			key[id] = i%2 == 0
			given[id] = key[id] == (i < right)
		}
		for i, thpt := range []bool{false, true} {
			q := answeredQuestion{kind: "true_false", key: answerKey{Statements: key},
				answer: &answer{Statements: given}, points: 2, thptScale: thpt}
			if got, err := q.score(); err != nil || got != want[i] {
				t.Errorf("%d right, thpt %v: got %v, %v, want %v", right, thpt, got, err, want[i])
			}
		}
	}
	q := answeredQuestion{kind: "true_false", key: answerKey{Statements: map[string]bool{"a": false, "b": true}},
		answer: &answer{Statements: map[string]bool{"b": true}}, points: 1}
	if got, _ := q.score(); got != 0.5 {
		t.Errorf("a blank statement must not count as false: got %v", got)
	}
}

func TestScoreNumeric(t *testing.T) {
	const free = -1
	for _, tc := range []struct {
		key      string
		exact    bool
		decimals int
		text     string
		right    bool
	}{
		{"4.0", false, free, "4", true},
		{"4", false, free, "4,0", true},
		{"4", false, free, " 4.00 ", true},
		{"4", false, free, "4.1", false},
		{"4", false, free, "bốn", false},
		{"4", false, free, "", false},
		{"0", false, free, "-0", true},
		{"-2.5", false, free, "−2,5", true},
		{"-2.5", false, free, "2,5", false},
		{"2.4565", false, 2, "2.46", true},
		{"2.4565", false, 2, "2,457", true},
		{"2.4565", false, 2, "2.45", false},
		{"4", true, 3, "4.000", true},
		{"4", true, 3, "4,000", true},
		{"4", true, 3, "4", false},
		{"1.5", true, 3, "1,500", true},
		{"1.5", true, 3, "1.5", false},
		{"2.4565", true, 3, "2.457", true},
		{"2.4565", true, 3, "2,457", true},
		{"2.4565", true, 3, "2.456", false},
		{"2.4565", true, 3, "2.4565", false},
		{"1.005", true, 2, "1.01", true}, // float64 would give 1.00
		{"-1.005", true, 2, "-1.01", true},
		{"7", true, 0, "7", true},
		{"7", true, 0, "7.0", false},
	} {
		q := answeredQuestion{kind: "numeric", key: answerKey{Value: tc.key}, answer: &answer{Text: tc.text}, points: 1}
		q.content.Exact = tc.exact
		if tc.decimals >= 0 {
			q.content.Decimals = &tc.decimals
		}
		if got, err := q.score(); err != nil || (got == 1) != tc.right {
			t.Errorf("%+v: got %v, %v", tc, got, err)
		}
	}
}

func TestScoreWithoutKey(t *testing.T) {
	for _, kind := range []string{"multiple_choice", "true_false", "numeric", "essay"} {
		if _, err := (answeredQuestion{kind: kind, points: 1}).score(); err == nil {
			t.Errorf("%s without a key must not be scored", kind)
		}
	}
}
