package main

import (
	"fmt"
	"math"
	"math/big"
	"regexp"
	"slices"
	"strings"
)

type option struct {
	ID   string `json:"id"`
	Text string `json:"text"`
}

// questionContent, answerKey and answer hold the fields of every question type. A question only uses those of its own.
type questionContent struct {
	Options    []option `json:"options,omitempty"`
	Multiple   bool     `json:"multiple,omitempty"`
	Statements []option `json:"statements,omitempty"`
	FixedOrder bool     `json:"fixedOrder,omitempty"`
	Exact      bool     `json:"exact,omitempty"`    // the learner must write all the decimals
	Decimals   *int     `json:"decimals,omitempty"` // round to this many before comparing
}

type answerKey struct {
	Correct    []string        `json:"correct,omitempty"`
	Statements map[string]bool `json:"statements,omitempty"`
	Value      string          `json:"value,omitempty"`
}

type answer struct {
	Selected   []string        `json:"selected,omitempty"`
	Statements map[string]bool `json:"statements,omitempty"` // without the ones left blank
	Text       string          `json:"text,omitempty"`       // as typed
}

func (a *answer) blank() bool {
	if a == nil {
		return true
	}
	_, _, isNumber := parseNumber(a.Text)
	return len(a.Selected) == 0 && len(a.Statements) == 0 && !isNumber
}

type answeredQuestion struct {
	kind            string
	content         questionContent
	key             answerKey
	answer          *answer
	points, penalty float64
	thptScale       bool
}

func (q answeredQuestion) score() (float64, error) {
	switch {
	case q.kind == "multiple_choice" && len(q.key.Correct) > 0:
		if q.answer == nil || len(q.answer.Selected) == 0 {
			return 0, nil
		}
		selected := slices.Compact(slices.Sorted(slices.Values(q.answer.Selected)))
		if slices.Equal(selected, slices.Sorted(slices.Values(q.key.Correct))) {
			return q.points, nil
		}
		return -q.penalty, nil

	case q.kind == "true_false" && len(q.key.Statements) > 0:
		if q.answer == nil {
			return 0, nil
		}
		right := 0
		for id, want := range q.key.Statements {
			if got, answered := q.answer.Statements[id]; answered && got == want {
				right++
			}
		}
		if q.thptScale && len(q.key.Statements) == 4 {
			return q.points * [5]float64{0, 0.1, 0.25, 0.5, 1}[right], nil
		}
		return q.points * float64(right) / float64(len(q.key.Statements)), nil

	case q.kind == "numeric":
		want, _, ok := parseNumber(q.key.Value)
		places := q.content.Decimals
		if !ok || q.content.Exact && places == nil {
			break
		}
		if q.answer == nil {
			return 0, nil
		}
		got, decimals, ok := parseNumber(q.answer.Text)
		if !ok || q.content.Exact && decimals != *places {
			return 0, nil
		}
		if places != nil {
			want, got = roundTo(want, *places), roundTo(got, *places)
		}
		if want.Cmp(got) != 0 {
			return 0, nil
		}
		return q.points, nil
	}
	return 0, fmt.Errorf("cannot score question type %q with key %+v", q.kind, q.key)
}

func totalScore(earned, possible, maxScore float64) float64 {
	return math.Round(earned/possible*maxScore*100) / 100
}

var numberPattern = regexp.MustCompile(`^[+-]?[0-9]{1,20}(\.[0-9]{1,10})?$`)

// cleanNumber writes a typed number with a decimal point and a plain minus sign.
func cleanNumber(text string) string {
	return strings.NewReplacer(",", ".", "−", "-").Replace(strings.TrimSpace(text))
}

// parseNumber uses exact decimals, because float64 rounds numbers such as 1.005 the wrong way.
func parseNumber(text string) (value *big.Rat, decimals int, ok bool) {
	text = cleanNumber(text)
	if !numberPattern.MatchString(text) {
		return nil, 0, false
	}
	value, ok = new(big.Rat).SetString(text)
	_, fraction, _ := strings.Cut(text, ".")
	return value, len(fraction), ok
}

// roundTo rounds a half away from zero.
func roundTo(value *big.Rat, decimals int) *big.Rat {
	rounded, _ := new(big.Rat).SetString(value.FloatString(decimals))
	return rounded
}
