package main

import (
	"fmt"
	"math"
	"math/big"
	"regexp"
	"slices"
	"strings"

	"golang.org/x/text/unicode/norm"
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

	Blanks        []string `json:"blanks,omitempty"` // the prompt shows blank "1" where it says [[1]]
	CaseSensitive bool     `json:"caseSensitive,omitempty"`
	Left          []option `json:"left,omitempty"`
	Right         []option `json:"right,omitempty"` // may have more items than Left
	Items         []option `json:"items,omitempty"`
}

type answerKey struct {
	Correct    []string        `json:"correct,omitempty"`
	Statements map[string]bool `json:"statements,omitempty"`
	Value      string          `json:"value,omitempty"`

	Blanks map[string][]string `json:"blanks,omitempty"` // every accepted text of a blank
	Pairs  map[string]string   `json:"pairs,omitempty"`  // left id to right id
	Order  []string            `json:"order,omitempty"`
}

type answer struct {
	Selected   []string        `json:"selected,omitempty"`
	Statements map[string]bool `json:"statements,omitempty"` // without the ones left blank
	Text       string          `json:"text,omitempty"`       // as typed

	Blanks map[string]string `json:"blanks,omitempty"` // without the ones left blank, like Pairs
	Pairs  map[string]string `json:"pairs,omitempty"`
	Order  []string          `json:"order,omitempty"` // may stop before the last item
	Essay  string            `json:"essay,omitempty"`
}

func (a *answer) blank() bool {
	if a == nil {
		return true
	}
	_, _, isNumber := parseNumber(a.Text)
	return len(a.Selected)+len(a.Statements)+len(a.Blanks)+len(a.Pairs)+len(a.Order)+len(a.Essay) == 0 && !isNumber
}

type answeredQuestion struct {
	kind            string
	content         questionContent
	key             answerKey
	answer          *answer
	points, penalty float64
	thptScale       bool
}

// share gives every part of a question the same points.
func (q answeredQuestion) share(right, parts int) float64 {
	return q.points * float64(right) / float64(parts)
}

// ungraded reports whether a Lecturer has to score the answer. A blank essay earns nothing without one.
func (q answeredQuestion) ungraded() bool {
	return q.kind == "essay" && q.answer != nil && q.answer.Essay != ""
}

func (q answeredQuestion) score() (float64, error) {
	switch {
	case q.kind == "essay" && !q.ungraded():
		return 0, nil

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
		return q.share(right, len(q.key.Statements)), nil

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

	case q.kind == "fill_blank" && len(q.key.Blanks) > 0:
		if q.answer == nil {
			return 0, nil
		}
		right := 0
		for id, accepted := range q.key.Blanks {
			got := cleanBlank(q.answer.Blanks[id], q.content.CaseSensitive)
			if got != "" && slices.ContainsFunc(accepted, func(text string) bool {
				return cleanBlank(text, q.content.CaseSensitive) == got
			}) {
				right++
			}
		}
		return q.share(right, len(q.key.Blanks)), nil

	case q.kind == "matching" && len(q.key.Pairs) > 0:
		if q.answer == nil {
			return 0, nil
		}
		right := 0
		for left, want := range q.key.Pairs {
			if sameText(q.content.Right, q.answer.Pairs[left], want) {
				right++
			}
		}
		return q.share(right, len(q.key.Pairs)), nil

	case q.kind == "ordering" && len(q.key.Order) > 0:
		if q.answer == nil {
			return 0, nil
		}
		right := 0
		for i, want := range q.key.Order {
			if i < len(q.answer.Order) && sameText(q.content.Items, q.answer.Order[i], want) {
				right++
			}
		}
		return q.share(right, len(q.key.Order)), nil
	}
	return 0, fmt.Errorf("cannot score question type %q with key %+v", q.kind, q.key)
}

// sameText also accepts another item that reads the same, because the learner cannot tell them apart.
func sameText(items []option, got, want string) bool {
	text := func(id string) string {
		i := slices.IndexFunc(items, func(o option) bool { return o.ID == id })
		if i < 0 {
			return ""
		}
		return strings.TrimSpace(items[i].Text)
	}
	return got == want || text(got) != "" && text(got) == text(want)
}

func totalScore(earned, possible, maxScore float64) float64 {
	return math.Round(earned/possible*maxScore*100) / 100
}

// The tone mark of these vowels is typed in either place, as in hoà and hòa.
var toneMarks = strings.NewReplacer("oà", "òa", "oá", "óa", "oả", "ỏa", "oã", "õa", "oạ", "ọa",
	"oè", "òe", "oé", "óe", "oẻ", "ỏe", "oẽ", "õe", "oẹ", "ọe", "uỳ", "ùy", "uý", "úy", "uỷ", "ủy", "uỹ", "ũy", "uỵ", "ụy")

// cleanBlank ignores spaces around and between words, and the case unless it matters.
// src/lib/answer.ts repeats these rules to mark each blank in the review.
func cleanBlank(text string, caseSensitive bool) string {
	text = strings.Join(strings.Fields(norm.NFC.String(text)), " ")
	if !caseSensitive {
		text = strings.ToLower(text)
	}
	return toneMarks.Replace(text)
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
