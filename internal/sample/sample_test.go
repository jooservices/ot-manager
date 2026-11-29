package sample

import (
	"context"
	_ "embed" // the reference figures
	"encoding/json"
	"errors"
	"strconv"
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/calculation"
	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/importer"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

//go:embed testdata/reference.json
var referenceJSON []byte

// reference is the result of an independent calculation, per "CODE|month number".
type reference map[string]struct {
	Min, Tax, Money, TaxMoney, DX, MX, YX int64
}

func newStore(t *testing.T) *store.Store {
	t.Helper()
	s := testkit.Must(store.Open(ctx, ":memory:")).At(t)
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func loaded(t *testing.T) *store.Store {
	t.Helper()
	st := newStore(t)
	testkit.NoError(t, Load(ctx, st, directory.NewHolidays(st), importer.New(st)))
	return st
}

func TestTheSampleLoads(t *testing.T) {
	st := loaded(t)
	depts, emps := testkit.Must(st.Departments(ctx)).At(t), testkit.Must(st.Employees(ctx)).At(t)
	testkit.Eq(t, "departments and people", [2]int{len(depts), len(emps)}, [2]int{9, 45})
	testkit.Eq(t, "overtime rows", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 460)
	testkit.Eq(t, "attendance rows", len(testkit.Must(st.Rows(ctx, store.KindAttendance, 0)).At(t)), 6885)
	testkit.Eq(t, "holidays", len(testkit.Must(st.Holidays(ctx)).At(t)), 13)
	testkit.Eq(t, "months", len(testkit.Must(st.Months(ctx)).At(t)), 5)
}

func TestTheNextCodeContinuesAfterTheSample(t *testing.T) {
	st := loaded(t)
	emp := testkit.Must(directory.NewEmployees(st).Create(ctx, directory.EmployeeInput{Name: "Mới", DeptID: 1})).At(t)
	testkit.Eq(t, "code", emp.Code, "BTR009")
}

func TestLoadingTwiceGivesTheSameData(t *testing.T) {
	st := loaded(t)
	testkit.NoError(t, Load(ctx, st, directory.NewHolidays(st), importer.New(st)))
	testkit.Eq(t, "people", len(testkit.Must(st.Employees(ctx)).At(t)), 45)
}

// The sample reproduces, for every person and month, the figures of the independent reference calculation.
func TestTheSampleMatchesTheReferenceCalculation(t *testing.T) {
	st := loaded(t)
	var ref reference
	testkit.NoError(t, json.Unmarshal(referenceJSON, &ref))
	svc := calculation.New(st, rules.New(st))
	seen := 0
	for month := 7; month <= 11; month++ {
		for _, row := range testkit.Must(svc.Report(ctx, 202600+month)).At(t).Summary {
			want, ok := ref[row.Code+"|"+strconv.Itoa(month)]
			if !ok {
				testkit.Eq(t, row.Code+" has no overtime", row.Minutes, 0)
				continue
			}
			seen++
			got := [7]int64{int64(row.Minutes), int64(row.Taxable), row.Money, row.TaxMoney, int64(row.DayExcess), int64(row.MonthExcess), int64(row.YearExcess)}
			testkit.Eq(t, row.Code+"|"+strconv.Itoa(month), got, [7]int64{want.Min, want.Tax, want.Money, want.TaxMoney, want.DX, want.MX, want.YX})
		}
	}
	testkit.Eq(t, "every reference entry was compared", seen, len(ref))
}

var errBoom = errors.New("boom")

// failing fails the step named by on and otherwise behaves like a store that accepts everything.
type failing struct{ on string }

func (f failing) fail(step string) error {
	if f.on == step {
		return errBoom
	}
	return nil
}

func (f failing) Reset(context.Context) error { return f.fail("reset") }
func (f failing) CreateDepartment(context.Context, store.Department) (int64, error) {
	return 1, f.fail("department")
}
func (f failing) NextDepartmentSeq(context.Context, int64) (int64, error) { return 1, f.fail("seq") }
func (f failing) CreateEmployee(context.Context, store.Employee) (int64, error) {
	return 1, f.fail("employee")
}
func (f failing) EnsureDefaults(context.Context) error { return f.fail("holidays") }
func (f failing) Import(_ context.Context, kind store.Kind, _ string, _ [][]any) (fileimport.Report, error) {
	return fileimport.Report{}, f.fail("import " + string(kind))
}

func TestEveryStepReportsItsFailure(t *testing.T) {
	for _, step := range []string{"reset", "holidays", "department", "seq", "employee", "import ot", "import bcc"} {
		f := failing{step}
		testkit.ErrIs(t, step, Load(ctx, f, f, f), errBoom)
	}
}

type refusing struct{ failing }

func (refusing) Import(context.Context, store.Kind, string, [][]any) (fileimport.Report, error) {
	return fileimport.Report{Errors: []string{"Dòng 2: x"}}, nil
}

func TestARefusedFileIsAnError(t *testing.T) {
	r := refusing{}
	err := Load(ctx, r, r, r)
	testkit.ErrIs(t, "refused", err, errRefused)
	if !strings.Contains(err.Error(), "Dòng 2: x") {
		t.Errorf("error = %v", err)
	}
}

func TestADamagedDataFileIsAnError(t *testing.T) {
	old := unmarshal
	unmarshal = func([]byte, any) error { return errBoom }
	t.Cleanup(func() { unmarshal = old })
	f := failing{}
	testkit.ErrIs(t, "decode", Load(ctx, f, f, f), errBoom)
}
