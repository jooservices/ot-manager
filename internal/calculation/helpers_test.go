package calculation

import (
	"context"
	"encoding/json"
	"testing"

	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

// Excel serials used by the tests (all 2026).
const (
	wed1Jul = 46204.0
	thu2Jul = 46205.0
	sat4Jul = 46207.0
	sun5Jul = 46208.0
	sat1Aug = 46235.0
)

type world struct {
	t     *testing.T
	st    *store.Store
	dept  int64
	rules rules.Service
}

// newWorld has one department (Sunday off) and a store with the default rules.
func newWorld(t *testing.T) *world {
	t.Helper()
	st := testkit.Must(store.Open(ctx, ":memory:")).At(t)
	t.Cleanup(func() { _ = st.Close() })
	dept := testkit.Must(st.CreateDepartment(ctx, store.Department{Key: "BTR", Name: "Bảo trì", SunOff: true})).At(t)
	return &world{t: t, st: st, dept: dept, rules: rules.New(st)}
}

func (w *world) hire(code, name string, salary int64) int64 {
	w.t.Helper()
	return testkit.Must(w.st.CreateEmployee(ctx, store.Employee{Code: code, Name: name, DeptID: w.dept, Salary: salary})).At(w.t)
}

func rowOf(month int, cells []any) store.Row {
	data := mustJSON(cells)
	return store.Row{Month: month, Data: string(data)}
}

// otCells builds a row of the OT list; times are minutes after midnight.
func otCells(name, status string, day float64, from, to int, created any) []any {
	c := make([]any, 14)
	for i := range c {
		c[i] = ""
	}
	c[fileimport.OTName], c[fileimport.OTStatus], c[fileimport.OTDate] = name, status, day
	c[fileimport.OTStart], c[fileimport.OTEnd] = float64(from)/1440, float64(to)/1440
	c[fileimport.OTCreated] = created
	return c
}

func attCells(code string, day any, in, out int) []any {
	c := make([]any, 55)
	for i := range c {
		c[i] = ""
	}
	c[fileimport.AttCode], c[fileimport.AttDate] = code, day
	c[fileimport.AttIn], c[fileimport.AttOut] = float64(in)/1440, float64(out)/1440
	return c
}

func (w *world) load(kind store.Kind, rows ...store.Row) {
	w.t.Helper()
	testkit.NoError(w.t, w.st.ReplaceFile(ctx, kind, "file.xls", rows))
}

func (w *world) report(month int) Report {
	w.t.Helper()
	return testkit.Must(New(w.st, w.rules).Report(ctx, month)).At(w.t)
}

func (w *world) svc() Service { return New(w.st, w.rules) }

func hm(h, m int) int { return h*60 + m }

// fixedRules lets a test choose the caps.
type fixedRules struct {
	s   rules.Settings
	err error
}

func (f fixedRules) Get(context.Context) (rules.Settings, error) { return f.s, f.err }

func mustJSON(v any) []byte {
	data, err := json.Marshal(v)
	if err != nil {
		panic(err)
	}
	return data
}
