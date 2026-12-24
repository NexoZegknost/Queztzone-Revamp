package main

import (
	"fmt"
	"math"
	"slices"
)

type option struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

type multipleChoiceContent struct {
	Options    []option `json:"options"`
	Multiple   bool     `json:"multiple"`
	FixedOrder bool     `json:"fixedOrder"`
}

type multipleChoiceKey struct {
	Correct []string `json:"correct"`
}

type multipleChoiceResponse struct {
	Selected []string `json:"selected"`
}

func scoreQuestion(kind string, key multipleChoiceKey, response *multipleChoiceResponse, points, penalty float64) (float64, error) {
	if kind != "multiple_choice" {
		return 0, fmt.Errorf("cannot score question type %q", kind)
	}
	if len(key.Correct) == 0 {
		return 0, fmt.Errorf("question has no answer key")
	}
	if response == nil || len(response.Selected) == 0 {
		return 0, nil
	}
	selected := slices.Compact(slices.Sorted(slices.Values(response.Selected)))
	if slices.Equal(selected, slices.Sorted(slices.Values(key.Correct))) {
		return points, nil
	}
	return -penalty, nil
}

func totalScore(earned, possible, maxScore float64) float64 {
	return math.Round(earned/possible*maxScore*100) / 100
}
