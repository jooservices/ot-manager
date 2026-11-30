package store

import (
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func TestTheQuestionsAreKeptWithTheirAnswers(t *testing.T) {
	s := newStore(t)
	all := testkit.Must(s.QuizQuestions(ctx)).At(t)
	testkit.Eq(t, "four questions", len(all), 4)
	testkit.Eq(t, "the first", [2]string{all[0].Text, all[0].Answer}, [2]string{"NQC là gì ?", "1 Nam Quốc Cang"})
	testkit.Eq(t, "the last", all[3].Answer, "Hủ tiếu Nguyễn Trải")
	for _, q := range all {
		seen := map[string]bool{q.Answer: true}
		for _, w := range q.Wrong {
			testkit.Eq(t, q.Text+": the wrong answer "+w+" is new", seen[w], false)
			seen[w] = true
		}
		testkit.Eq(t, q.Text+": enough wrong answers to draw from", len(q.Wrong) >= 10, true)
	}
}

func TestBrokenOptionsAreReported(t *testing.T) {
	s := newStore(t)
	_, err := s.db.ExecContext(ctx, "UPDATE quiz_questions SET wrong = 'not json' WHERE id = 1")
	testkit.NoError(t, err)
	_, err = s.QuizQuestions(ctx)
	testkit.Fails(t, "bad options", err)
	testkit.NoError(t, s.Close())
	_, err = s.QuizQuestions(ctx)
	testkit.Fails(t, "closed", err)
}
