package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"testing/fstest"
	"time"

	"github.com/jooservices/ot-manager/internal/backup"
	"github.com/jooservices/ot-manager/internal/calculation"
	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/importer"
	"github.com/jooservices/ot-manager/internal/journal"
	"github.com/jooservices/ot-manager/internal/maintenance"
	"github.com/jooservices/ot-manager/internal/quiz"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/sample"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

var errBoom = errors.New("boom")

// faulty is a store whose named reads fail from the n-th call on (fail[name] = n, 1 = always).
type faulty struct {
	*store.Store
	fail  map[string]int
	calls map[string]int
	empty map[string]bool // the named list is read as having nothing in it
}

func (f faulty) err(name string) error {
	f.calls[name]++
	if n := f.fail[name]; n > 0 && f.calls[name] >= n {
		return errBoom
	}
	return nil
}

func (f faulty) Departments(c context.Context) ([]store.Department, error) {
	if err := f.err("departments"); err != nil {
		return nil, err
	}
	return f.Store.Departments(c)
}

func (f faulty) Employees(c context.Context) ([]store.Employee, error) {
	if err := f.err("employees"); err != nil {
		return nil, err
	}
	return f.Store.Employees(c)
}

func (f faulty) Holidays(c context.Context) ([]store.Holiday, error) {
	if err := f.err("holidays"); err != nil {
		return nil, err
	}
	return f.Store.Holidays(c)
}

func (f faulty) Setting(c context.Context, key string) (string, bool, error) {
	if err := f.err("settings"); err != nil {
		return "", false, err
	}
	return f.Store.Setting(c, key)
}

func (f faulty) Months(c context.Context) ([]int, error) {
	if err := f.err("months"); err != nil {
		return nil, err
	}
	return f.Store.Months(c)
}

func (f faulty) FileInfo(c context.Context, k store.Kind) (store.File, error) {
	if err := f.err("fileinfo"); err != nil {
		return store.File{}, err
	}
	return f.Store.FileInfo(c, k)
}

func (f faulty) RowCount(c context.Context, k store.Kind) (int, error) {
	if err := f.err("rowcount"); err != nil {
		return 0, err
	}
	return f.Store.RowCount(c, k)
}

func (f faulty) Batches(c context.Context, k store.Kind) ([]store.Batch, error) {
	if err := f.err("batches"); err != nil {
		return nil, err
	}
	return f.Store.Batches(c, k)
}

func (f faulty) MonthsOf(c context.Context, k store.Kind) ([]int, error) {
	if err := f.err("monthsof"); err != nil {
		return nil, err
	}
	return f.Store.MonthsOf(c, k)
}

func (f faulty) QuizQuestions(c context.Context) ([]store.Quiz, error) {
	if err := f.err("quiz"); err != nil {
		return nil, err
	}
	if f.empty["quiz"] {
		return nil, nil
	}
	return f.Store.QuizQuestions(c)
}

func (f faulty) PutSetting(c context.Context, key, value string) error {
	if err := f.err("putsetting"); err != nil {
		return err
	}
	return f.Store.PutSetting(c, key, value)
}

func (f faulty) Rows(c context.Context, k store.Kind, m int) ([]store.Row, error) {
	if err := f.err("rows"); err != nil {
		return nil, err
	}
	return f.Store.Rows(c, k, m)
}

// env is an application over an in-memory store.
type env struct {
	t         *testing.T
	st        *store.Store
	f         faulty
	h         http.Handler
	stopped   atomic.Bool
	restarted atomic.Bool
	updater   *fakeUpdater
	appr      *approverFake
	logs      []string
	// what the automatic backups report
	backupDir string
	backups   []backup.Info
	backupErr error
}

func newEnv(t *testing.T) *env {
	t.Helper()
	st := testkit.Must(store.Open(ctx, ":memory:")).At(t)
	t.Cleanup(func() { _ = st.Close() })
	e := &env{t: t, st: st, updater: &fakeUpdater{}, appr: &approverFake{Store: journal.New(st)}, f: faulty{Store: st, fail: map[string]int{}, calls: map[string]int{}, empty: map[string]bool{}}}
	e.h = New(Config{
		Departments: directory.NewDepartments(e.f), Employees: directory.NewEmployees(e.f), Holidays: directory.NewHolidays(e.f),
		Rules: rules.New(e.f), Importer: importer.New(e.f), Calculation: calculation.New(e.f, rules.New(e.f)), Data: e.f,
		Maintenance: maintenance.New(e.f, directory.NewHolidays(e.f), func(c context.Context, part string) error {
			return sample.Seed(c, e.f, importer.New(e.f), part)
		}),
		Backups:  func() (string, []backup.Info, error) { return e.backupDir, e.backups, e.backupErr },
		Shutdown: func() { e.stopped.Store(true) },
		Updater:  e.updater,
		Approver: e.appr,
		Quiz:     quiz.New(e.f, e.f),
		Restart:  func() { e.restarted.Store(true) },
		Web:      fstest.MapFS{"index.html": {Data: []byte("<html>ok</html>")}},
		Version:  "test",
		Now:      func() time.Time { return time.Date(2026, 11, 30, 9, 5, 0, 0, time.UTC) },
		Logf:     func(format string, _ ...any) { e.logs = append(e.logs, format) },
	})
	return e
}

// call sends a request from this machine's own page and returns the response.
func (e *env) call(method, path string, body any) *httptest.ResponseRecorder {
	e.t.Helper()
	var reader *bytes.Reader
	switch b := body.(type) {
	case nil:
		reader = bytes.NewReader(nil)
	case string:
		reader = bytes.NewReader([]byte(b))
	case []byte:
		reader = bytes.NewReader(b)
	default:
		reader = bytes.NewReader(testkit.Must(json.Marshal(b)).At(e.t))
	}
	r := httptest.NewRequest(method, path, reader)
	r.Host = "127.0.0.1:8080"
	r.Header.Set("Origin", "http://127.0.0.1:8080")
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, r)
	return w
}

func (e *env) status(method, path string, body any) int { return e.call(method, path, body).Code }

// decode reads the JSON body of a response.
func decode[T any](t *testing.T, w *httptest.ResponseRecorder) T {
	t.Helper()
	var v T
	testkit.NoError(t, json.Unmarshal(w.Body.Bytes(), &v))
	return v
}

func (e *env) errorMessage(w *httptest.ResponseRecorder) string { return decode[failure](e.t, w).Error }

func contains(t *testing.T, s, want string) {
	t.Helper()
	if !strings.Contains(s, want) {
		t.Errorf("%q does not contain %q", s, want)
	}
}

// seedAll adds the four parts of the sample data through the API.
func (e *env) seedAll() {
	e.t.Helper()
	for _, part := range sample.Parts {
		testkit.Eq(e.t, part, e.status("POST", "/api/seed/"+part, nil), http.StatusNoContent)
	}
}
