package store

import (
	"context"
	"encoding/json"
)

// Quiz is one question with the text of the right answer and the pool of wrong ones the choices are drawn from.
type Quiz struct {
	ID     int64
	Text   string
	Wrong  []string
	Answer string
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
		if err := json.Unmarshal([]byte(r.Wrong), &q.Wrong); err != nil {
			return nil, err
		}
		out = append(out, q)
	}
	return out, nil
}
