package main

import "testing"

func TestScoring(t *testing.T) {
	key := multipleChoiceKey{Correct: []string{"b", "a"}}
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
		got, err := scoreQuestion("multiple_choice", key, &multipleChoiceResponse{tc.selected}, 2, 0.5)
		if err != nil || got != tc.want {
			t.Errorf("%s: got %v, %v, want %v", tc.name, got, err, tc.want)
		}
	}
	if got, err := scoreQuestion("multiple_choice", key, nil, 2, 0.5); got != 0 || err != nil {
		t.Errorf("no answer: got %v, %v", got, err)
	}
	if _, err := scoreQuestion("numeric", key, nil, 2, 0); err == nil {
		t.Error("an unsupported type must not be scored")
	}
	if got := totalScore(1, 3, 10); got != 3.33 {
		t.Errorf("total: got %v", got)
	}
	if got := totalScore(-0.25, 1, 10); got != -2.5 {
		t.Errorf("negative total: got %v", got)
	}
}
