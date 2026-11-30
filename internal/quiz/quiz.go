// Package quiz asks the questions the person must answer now and then to go on using the application. The right
// answers stay on the server: a question is sent with its choices only, in an order drawn each time, and an
// answer is checked here.
package quiz

import (
	"context"
	"math/rand/v2"

	"github.com/jooservices/ot-manager/internal/store"
)

// Source is where the questions are kept.
type Source interface {
	QuizQuestions(ctx context.Context) ([]store.Quiz, error)
}

// Key is the setting that tells whether questions are asked; there is nothing stored while they are.
const Key = "quiz"

// Settings keeps the setting that switches the questions off.
type Settings interface {
	Setting(ctx context.Context, key string) (string, bool, error)
	PutSetting(ctx context.Context, key, value string) error
}

// Random draws numbers; tests replace it to get a known order.
type Random interface {
	IntN(n int) int
	Perm(n int) []int
}

type system struct{}

func (system) IntN(n int) int   { return rand.IntN(n) }
func (system) Perm(n int) []int { return rand.Perm(n) }

// Question is what the person sees: the text and the choices, without the right one.
type Question struct {
	ID      int64    `json:"id"`
	Text    string   `json:"text"`
	Options []string `json:"options"`
}

// Service draws questions and checks answers.
type Service struct {
	src Source
	set Settings
	rnd Random
}

// New returns a Service over a source of questions.
func New(src Source, set Settings) Service { return Service{src: src, set: set, rnd: system{}} }

// WithRandom returns the service drawing with rnd.
func (s Service) WithRandom(rnd Random) Service { s.rnd = rnd; return s }

// Next draws a question other than the one with id not, when there is another; ok is false when there is none.
func (s Service) Next(ctx context.Context, not int64) (Question, bool, error) {
	all, err := s.src.QuizQuestions(ctx)
	if err != nil || len(all) == 0 {
		return Question{}, false, err
	}
	pool := make([]store.Quiz, 0, len(all))
	for _, q := range all {
		if q.ID != not {
			pool = append(pool, q)
		}
	}
	if len(pool) == 0 {
		pool = all
	}
	q := pool[s.rnd.IntN(len(pool))]
	return Question{ID: q.ID, Text: q.Text, Options: s.choices(q)}, true, nil
}

// choices are the right answer and two wrong ones drawn from the pool, in an order drawn each time.
func (s Service) choices(q store.Quiz) []string {
	options := []string{q.Answer}
	for _, at := range s.rnd.Perm(len(q.Wrong)) {
		if len(options) == Choices {
			break
		}
		options = append(options, q.Wrong[at])
	}
	out := make([]string, len(options))
	for i, at := range s.rnd.Perm(len(options)) {
		out[i] = options[at]
	}
	return out
}

// Choices is how many choices a question is shown with: the right answer and two wrong ones.
const Choices = 3

// Check says whether choice is the right answer of question id; an unknown question is never right.
func (s Service) Check(ctx context.Context, id int64, choice string) (bool, error) {
	all, err := s.src.QuizQuestions(ctx)
	if err != nil {
		return false, err
	}
	for _, q := range all {
		if q.ID == id {
			return q.Answer == choice, nil
		}
	}
	return false, nil
}

// Enabled says whether questions are asked; they are, unless they were switched off.
func (s Service) Enabled(ctx context.Context) (bool, error) {
	value, found, err := s.set.Setting(ctx, Key)
	return !found || value != "off", err
}

// SetEnabled switches the questions on or off.
func (s Service) SetEnabled(ctx context.Context, on bool) error {
	value := "on"
	if !on {
		value = "off"
	}
	return s.set.PutSetting(ctx, Key, value)
}
