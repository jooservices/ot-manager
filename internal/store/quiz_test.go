package store

import (
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func TestTheQuestionsAreKeptWithTheirAnswers(t *testing.T) {
	s := newStore(t)
	all := testkit.Must(s.QuizQuestions(ctx)).At(t)
	testkit.Eq(t, "four questions", len(all), 4)
	testkit.Eq(t, "the first", [3]any{all[0].Text, len(all[0].Options), all[0].Answer}, [3]any{"NQC là gì ?", 3, "Nam Quốc Cang"})
	testkit.Eq(t, "the last", all[3].Answer, "Hủ tiếu Nguyễn Trải")
}

func TestBrokenOptionsAreReported(t *testing.T) {
	s := newStore(t)
	_, err := s.db.ExecContext(ctx, "UPDATE quiz_questions SET options = 'not json' WHERE id = 1")
	testkit.NoError(t, err)
	_, err = s.QuizQuestions(ctx)
	testkit.Fails(t, "bad options", err)
	testkit.NoError(t, s.Close())
	_, err = s.QuizQuestions(ctx)
	testkit.Fails(t, "closed", err)
}
