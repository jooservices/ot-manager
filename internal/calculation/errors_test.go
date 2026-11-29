package calculation

import (
	"context"
	"errors"
	"testing"

	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var errBoom = errors.New("boom")

// failing wraps a store and fails the call named by on.
type failing struct {
	*store.Store
	on   string
	rows store.Kind
}

func (f failing) Departments(c context.Context) ([]store.Department, error) {
	if f.on == "departments" {
		return nil, errBoom
	}
	return f.Store.Departments(c)
}

func (f failing) Employees(c context.Context) ([]store.Employee, error) {
	if f.on == "employees" {
		return nil, errBoom
	}
	return f.Store.Employees(c)
}

func (f failing) Holidays(c context.Context) ([]store.Holiday, error) {
	if f.on == "holidays" {
		return nil, errBoom
	}
	return f.Store.Holidays(c)
}

func (f failing) Rows(c context.Context, k store.Kind, m int) ([]store.Row, error) {
	if f.on == "rows" && f.rows == k {
		return nil, errBoom
	}
	return f.Store.Rows(c, k, m)
}

func TestEveryReadFailureIsReturned(t *testing.T) {
	w := newWorld(t)
	for _, c := range []failing{
		{w.st, "departments", ""}, {w.st, "employees", ""}, {w.st, "holidays", ""},
		{w.st, "rows", store.KindOvertime}, {w.st, "rows", store.KindAttendance},
	} {
		_, err := New(c, w.rules).Report(ctx, 0)
		testkit.ErrIs(t, c.on+" "+string(c.rows), err, errBoom)
	}
}

func TestRulesFailureIsReturned(t *testing.T) {
	w := newWorld(t)
	_, err := New(w.st, fixedRules{err: errBoom}).Report(ctx, 0)
	testkit.ErrIs(t, "rules", err, errBoom)
}

func TestCorruptStoredRowsAreReported(t *testing.T) {
	w := newWorld(t)
	w.load(store.KindOvertime, store.Row{Month: jul, Data: "not json"})
	_, err := New(w.st, w.rules).Report(ctx, 0)
	testkit.Fails(t, "decode", err)
}

func TestAnInvalidHolidayIsReported(t *testing.T) {
	w := newWorld(t)
	testkit.NoError(t, w.st.SaveHoliday(ctx, store.Holiday{Day: "yesterday", Name: "x", Src: "x"}))
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(20, 0)))
	_, err := New(w.st, w.rules).Report(ctx, 0)
	testkit.Fails(t, "holiday", err)
}
