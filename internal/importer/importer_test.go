package importer

import (
	"context"
	"errors"
	"math"
	"testing"

	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

func newStore(t *testing.T) *store.Store {
	t.Helper()
	s := testkit.Must(store.Open(ctx, ":memory:")).At(t)
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func header(kind store.Kind) []any {
	cols := fileimport.Columns(kind)
	out := make([]any, len(cols))
	for i, c := range cols {
		out[i] = c
	}
	return out
}

func otRow(name string) []any {
	r := make([]any, 14)
	r[fileimport.OTName], r[fileimport.OTStatus], r[fileimport.OTDate] = name, fileimport.Approved, 46204.0
	r[fileimport.OTStart], r[fileimport.OTEnd] = 0.75, 0.875
	return r
}

func TestAValidFileIsStoredAndKnownPeopleAreNotWarnedAbout(t *testing.T) {
	st := newStore(t)
	testkit.Must(st.CreateEmployee(ctx, store.Employee{Code: "BTR001", Name: "Đặng Thu Hoa", Salary: 1, OldCodes: []string{"OLD1"}})).At(t)
	svc := New(st)
	report := testkit.Must(svc.Import(ctx, store.KindOvertime, "ot.xls", [][]any{header(store.KindOvertime), otRow("ĐẶNG THU HOA")})).At(t)
	testkit.Eq(t, "problems", len(report.Errors)+len(report.Warnings), 0)
	rows := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)
	testkit.Eq(t, "stored", [2]int{len(rows), rows[0].Month}, [2]int{1, 202607})
}

func TestAFileWithErrorsIsNotStored(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	report := testkit.Must(svc.Import(ctx, store.KindOvertime, "ot.xls", [][]any{header(store.KindOvertime), otRow("")})).At(t)
	testkit.Eq(t, "errors", len(report.Errors), 1)
	testkit.Eq(t, "stored", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 0)
}

func TestImportReplacesThePreviousFileAndClearRemovesIt(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	for range 2 {
		testkit.Must(svc.Import(ctx, store.KindOvertime, "ot.xls", [][]any{header(store.KindOvertime), otRow("An")})).At(t)
	}
	testkit.Eq(t, "one copy", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 1)
	testkit.NoError(t, svc.Clear(ctx, store.KindOvertime))
	testkit.Eq(t, "cleared", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 0)
}

func TestACellThatCannotBeEncodedIsAnError(t *testing.T) {
	row := otRow("An")
	row[fileimport.OTName+6] = math.NaN()
	_, err := New(newStore(t)).Import(ctx, store.KindOvertime, "ot.xls", [][]any{header(store.KindOvertime), row})
	testkit.Fails(t, "encode", err)
}

type brokenStore struct{ Store }

var errBoom = errors.New("boom")

func (brokenStore) Employees(context.Context) ([]store.Employee, error) { return nil, errBoom }

func TestAFailureToReadThePeopleIsReturned(t *testing.T) {
	_, err := New(brokenStore{newStore(t)}).Import(ctx, store.KindOvertime, "ot.xls", nil)
	testkit.ErrIs(t, "employees", err, errBoom)
}

func TestAnOvertimeFileCreatesTheDepartmentsItNamesOnce(t *testing.T) {
	st := newStore(t)
	testkit.Must(st.CreateDepartment(ctx, store.Department{Key: "BTR", Name: "Phòng Bảo trì"})).At(t)
	rowIn := func(name, unit string) []any {
		r := otRow(name)
		r[fileimport.OTUnit] = unit
		return r
	}
	cells := [][]any{header(store.KindOvertime), rowIn("An", "BẢO TRÌ"), rowIn("Bình", "Kế toán"), rowIn("Chi", "Kế toán")}
	report := testkit.Must(New(st).Import(ctx, store.KindOvertime, "ot.xls", cells)).At(t)
	testkit.Eq(t, "created", len(report.Created), 1)
	testkit.Eq(t, "name", report.Created[0], "Kế toán")
	testkit.Eq(t, "departments", len(testkit.Must(st.Departments(ctx)).At(t)), 2)
	again := testkit.Must(New(st).Import(ctx, store.KindOvertime, "ot.xls", cells)).At(t)
	testkit.Eq(t, "nothing new", len(again.Created), 0)
}

type noDepartments struct{ Store }

func (noDepartments) Departments(context.Context) ([]store.Department, error) { return nil, errBoom }

func TestAFailureToAddTheDepartmentsIsReturned(t *testing.T) {
	r := otRow("An")
	r[fileimport.OTUnit] = "Kế toán"
	_, err := New(noDepartments{newStore(t)}).Import(ctx, store.KindOvertime, "ot.xls", [][]any{header(store.KindOvertime), r})
	testkit.ErrIs(t, "departments", err, errBoom)
}

func TestAFailureToStoreTheFileIsReturned(t *testing.T) {
	st := newStore(t)
	testkit.NoError(t, st.Close())
	_, err := New(failRead{st}).Import(ctx, store.KindOvertime, "ot.xls", [][]any{header(store.KindOvertime), otRow("An")})
	testkit.Fails(t, "replace", err)
}

type failRead struct{ Store }

func (failRead) Employees(context.Context) ([]store.Employee, error) { return nil, nil }
