package httpapi

import (
	"net/http"
	"strconv"
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/quiz"
	"github.com/jooservices/ot-manager/internal/testkit"
)

func TestAQuestionIsDrawnWithoutItsAnswerAndAnswersAreChecked(t *testing.T) {
	e := newEnv(t)
	q := decode[quiz.Question](t, e.call("GET", "/api/quiz", nil))
	testkit.Eq(t, "three choices", len(q.Options), 3)
	for i := 0; i < 20; i++ {
		again := decode[quiz.Question](t, e.call("GET", "/api/quiz?not=0", nil))
		testkit.Eq(t, "always three, all different", [2]int{len(again.Options), len(map[string]bool{again.Options[0]: true, again.Options[1]: true, again.Options[2]: true})}, [2]int{3, 3})
	}
	testkit.Eq(t, "no answer is sent", e.call("GET", "/api/quiz", nil).Body.String()[0:1], "{")
	if body := e.call("GET", "/api/quiz", nil).Body.String(); strings.Contains(body, "answer") {
		t.Fatalf("the answer leaked: %s", body)
	}
	other := decode[quiz.Question](t, e.call("GET", "/api/quiz?not="+strconv.FormatInt(q.ID, 10), nil))
	testkit.Eq(t, "another question", other.ID != q.ID, true)
	right := map[string]string{"NQC là gì ?": "1 Nam Quốc Cang", "730 là gì ?": "7h30m", "Nếu lễ tân gọi bạn sẽ làm gì": "Nha sĩ yêu cầu làm cho xong", "HTNT là gì": "Hủ tiếu Nguyễn Trải"}[q.Text]
	testkit.Eq(t, "right", decode[map[string]bool](t, e.call("POST", "/api/quiz", answerInput{ID: q.ID, Choice: right}))["correct"], true)
	wrong := q.Options[0]
	if wrong == right {
		wrong = q.Options[1]
	}
	testkit.Eq(t, "wrong", decode[map[string]bool](t, e.call("POST", "/api/quiz", answerInput{ID: q.ID, Choice: wrong}))["correct"], false)
	testkit.Eq(t, "unknown question", decode[map[string]bool](t, e.call("POST", "/api/quiz", answerInput{ID: 999, Choice: right}))["correct"], false)
	testkit.Eq(t, "bad body", e.status("POST", "/api/quiz", "x"), http.StatusBadRequest)
}

func TestAFailureToReadTheQuestionsIsReported(t *testing.T) {
	e := newEnv(t)
	e.f.fail["quiz"] = 1
	testkit.Eq(t, "draw", e.status("GET", "/api/quiz", nil), http.StatusInternalServerError)
	e.f.fail["quiz"] = 1
	testkit.Eq(t, "check", e.status("POST", "/api/quiz", answerInput{ID: 1, Choice: "x"}), http.StatusInternalServerError)
}

func TestNothingIsAskedWhenNoQuestionIsKept(t *testing.T) {
	e := newEnv(t)
	e.f.empty["quiz"] = true
	testkit.Eq(t, "nothing", e.status("GET", "/api/quiz", nil), http.StatusNoContent)
}

func TestTheQuestionsCanBeSwitchedOffAndOn(t *testing.T) {
	e := newEnv(t)
	testkit.Eq(t, "on from the start", decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil)).Quiz, true)
	testkit.Eq(t, "off", e.status("PUT", "/api/quiz/enabled", enabledInput{Enabled: false}), http.StatusNoContent)
	testkit.Eq(t, "the page is told", decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil)).Quiz, false)
	testkit.Eq(t, "and nothing is asked", e.status("GET", "/api/quiz", nil), http.StatusNoContent)
	testkit.Eq(t, "on again", e.status("PUT", "/api/quiz/enabled", enabledInput{Enabled: true}), http.StatusNoContent)
	testkit.Eq(t, "asked again", e.status("GET", "/api/quiz", nil), http.StatusOK)
	testkit.Eq(t, "bad body", e.status("PUT", "/api/quiz/enabled", "x"), http.StatusBadRequest)
}

func TestAFailureToReadOrSaveTheSettingIsReported(t *testing.T) {
	e := newEnv(t)
	e.f.fail["putsetting"] = 1
	testkit.Eq(t, "save", e.status("PUT", "/api/quiz/enabled", enabledInput{Enabled: false}), http.StatusInternalServerError)
	e.f.fail["settings"] = 1
	testkit.Eq(t, "read for the draw", e.status("GET", "/api/quiz", nil), http.StatusInternalServerError)
	again := newEnv(t)
	again.f.fail["settings"] = 2 // the rules are read first, then the setting of the questions
	testkit.Eq(t, "read for the page", again.status("GET", "/api/bootstrap", nil), http.StatusInternalServerError)
}
