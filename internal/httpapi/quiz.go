package httpapi

import (
	"net/http"
	"strconv"
)

type answerInput struct {
	ID     int64  `json:"id"`
	Choice string `json:"choice"`
}

// nextQuiz draws a question, other than the one just asked (?not=id) when there is another.
func (a *api) nextQuiz(r *http.Request) (any, error) {
	not, _ := strconv.ParseInt(r.URL.Query().Get("not"), 10, 64)
	q, ok, err := a.Quiz.Next(r.Context(), not)
	if err != nil || !ok {
		return nil, err // no question is kept: nothing is asked
	}
	return q, nil
}

// answerQuiz says whether the choice is the right answer.
func (a *api) answerQuiz(r *http.Request) (any, error) {
	in, err := body[answerInput](r)
	if err != nil {
		return nil, err
	}
	ok, err := a.Quiz.Check(r.Context(), in.ID, in.Choice)
	return map[string]bool{"correct": ok}, err
}
