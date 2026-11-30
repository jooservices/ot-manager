package store

import (
	"context"
	"encoding/json"
)

// Quiz is one question with its choices and the text of the right one.
type Quiz struct {
	ID      int64
	Text    string
	Options []string
	Answer  string
}

// QuizQuestions lists every question.
func (s *Store) QuizQuestions(ctx context.Context) ([]Quiz, error) {
	rows, err := s.q.ListQuiz(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Quiz, 0, len(rows))
	for _, r := range rows {
		q := Quiz{ID: r.ID, Text: r.Text, Answer: r.Answer}
		if err := json.Unmarshal([]byte(r.Options), &q.Options); err != nil {
			return nil, err
		}
		out = append(out, q)
	}
	return out, nil
}
