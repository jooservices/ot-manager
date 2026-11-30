package quiz

import (
	"context"
	"errors"
	"testing"

	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

type source struct {
	list []store.Quiz
	err  error
}

func (s source) QuizQuestions(context.Context) ([]store.Quiz, error) { return s.list, s.err }

// fixed draws the first question and reverses the choices.
type fixed struct{}

func (fixed) IntN(int) int { return 0 }
func (fixed) Perm(n int) []int {
	out := make([]int, n)
	for i := range out {
		out[i] = n - 1 - i
	}
	return out
}

// memory keeps the setting in a map; a test can make it fail.
type memory struct {
	values map[string]string
	err    error
}

func (m *memory) Setting(_ context.Context, key string) (string, bool, error) {
	v, ok := m.values[key]
	return v, ok, m.err
}

func (m *memory) PutSetting(_ context.Context, key, value string) error {
	if m.err != nil {
		return m.err
	}
	if m.values == nil {
		m.values = map[string]string{}
	}
	m.values[key] = value
	return nil
}

var two = []store.Quiz{
	{ID: 1, Text: "Một", Wrong: []string{"b", "c", "d", "e"}, Answer: "a"},
	{ID: 2, Text: "Hai", Wrong: []string{"x"}, Answer: "y"},
}

func TestAQuestionIsDrawnWithShuffledChoicesAndNoAnswer(t *testing.T) {
	s := New(source{list: two}, &memory{}).WithRandom(fixed{})
	q, ok, err := s.Next(ctx, 0)
	testkit.NoError(t, err)
	testkit.Eq(t, "drawn: the right answer and two wrong ones, in a drawn order", [4]any{ok, q.ID, len(q.Options), q.Options[0]}, [4]any{true, int64(1), 3, "d"})
	testkit.Eq(t, "which ones", q.Options[0]+q.Options[1]+q.Options[2], "dea")
	q, _, _ = s.Next(ctx, 1)
	testkit.Eq(t, "another one than the last, with fewer wrong answers to draw from", [2]any{q.ID, len(q.Options)}, [2]any{int64(2), 2})
	one := New(source{list: two[:1]}, &memory{}).WithRandom(fixed{})
	q, _, _ = one.Next(ctx, 1)
	testkit.Eq(t, "the only one is asked again", q.ID, int64(1))
}

func TestNothingIsDrawnWhenThereAreNoQuestionsOrTheyCannotBeRead(t *testing.T) {
	_, ok, err := New(source{}, &memory{}).Next(ctx, 0)
	testkit.Eq(t, "none", [2]any{ok, err}, [2]any{false, error(nil)})
	_, _, err = New(source{err: errors.New("boom")}, &memory{}).Next(ctx, 0)
	testkit.Fails(t, "unreadable", err)
	_, err = New(source{err: errors.New("boom")}, &memory{}).Check(ctx, 1, "a")
	testkit.Fails(t, "check unreadable", err)
}

func TestOnlyTheRightChoiceOfAKnownQuestionIsRight(t *testing.T) {
	s := New(source{list: two}, &memory{})
	right, _ := s.Check(ctx, 2, "y")
	wrong, _ := s.Check(ctx, 2, "x")
	unknown, _ := s.Check(ctx, 9, "y")
	testkit.Eq(t, "answers", [3]bool{right, wrong, unknown}, [3]bool{true, false, false})
}

func TestTheSystemRandomStaysInRange(t *testing.T) {
	var r Random = system{}
	n := r.IntN(3)
	testkit.Eq(t, "in range", n >= 0 && n < 3, true)
	testkit.Eq(t, "a permutation", len(r.Perm(4)), 4)
}

func TestQuestionsAreAskedUnlessSwitchedOff(t *testing.T) {
	m := &memory{}
	s := New(source{list: two}, m)
	on, err := s.Enabled(ctx)
	testkit.Eq(t, "on from the start", [2]any{on, err}, [2]any{true, error(nil)})
	testkit.NoError(t, s.SetEnabled(ctx, false))
	on, _ = s.Enabled(ctx)
	testkit.Eq(t, "off", on, false)
	testkit.NoError(t, s.SetEnabled(ctx, true))
	on, _ = s.Enabled(ctx)
	testkit.Eq(t, "on again", on, true)
	m.err = errors.New("boom")
	_, err = s.Enabled(ctx)
	testkit.Fails(t, "unreadable", err)
	testkit.Fails(t, "unsaveable", s.SetEnabled(ctx, false))
}
