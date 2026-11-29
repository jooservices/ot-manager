package maintenance

import (
	"context"
	"errors"
	"testing"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/importer"
	"github.com/jooservices/ot-manager/internal/sample"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

func service(t *testing.T) (Service, *store.Store) {
	t.Helper()
	st := testkit.Must(store.Open(ctx, ":memory:")).At(t)
	t.Cleanup(func() { _ = st.Close() })
	hol := directory.NewHolidays(st)
	testkit.NoError(t, hol.EnsureDefaults(ctx))
	seed := func(c context.Context, part string) error { return sample.Seed(c, st, importer.New(st), part) }
	return New(st, hol, seed), st
}

func state(t *testing.T, s Service) State { return testkit.Must(s.State(ctx)).At(t) }

func TestAFreshApplicationIsEmpty(t *testing.T) {
	s, _ := service(t)
	testkit.Eq(t, "state", state(t, s), State{Empty: true})
}

func TestSeedingMakesItNonEmptyButPristine(t *testing.T) {
	s, _ := service(t)
	testkit.NoError(t, s.Seed(ctx, sample.PartDepartments))
	testkit.Eq(t, "state", state(t, s), State{Pristine: true})
}

func TestAnyChangeAfterSeedingIsNoticed(t *testing.T) {
	s, st := service(t)
	testkit.NoError(t, s.Seed(ctx, sample.PartDepartments))
	testkit.NoError(t, s.Seed(ctx, sample.PartEmployees))
	testkit.Eq(t, "after the people", state(t, s).Pristine, true)
	testkit.NoError(t, st.SaveHoliday(ctx, store.Holiday{Day: "2026-12-25", Name: "x", Src: "y"}))
	testkit.Eq(t, "after a change", state(t, s), State{})
}

func TestDataTheUserAddedIsNeverPristine(t *testing.T) {
	s, st := service(t)
	testkit.Must(st.CreateDepartment(ctx, store.Department{Key: "ABC", Name: "Mine"})).At(t)
	testkit.Eq(t, "state", state(t, s), State{})
}

func TestChangedHolidaysOrRulesMeanItIsNotEmpty(t *testing.T) {
	s, st := service(t)
	testkit.NoError(t, st.DeleteHoliday(ctx, "2026-01-01"))
	testkit.Eq(t, "fewer holidays", state(t, s).Empty, false)
	testkit.NoError(t, s.Reset(ctx))
	testkit.NoError(t, st.SaveHoliday(ctx, store.Holiday{Day: "2026-01-01", Name: "khác", Src: "Điều 112 BLLĐ 2019"}))
	testkit.Eq(t, "renamed holiday", state(t, s).Empty, false)
	testkit.NoError(t, s.Reset(ctx))
	testkit.NoError(t, st.PutSetting(ctx, "rules", "{}"))
	testkit.Eq(t, "saved rules", state(t, s).Empty, false)
}

func TestAFileCountsAsData(t *testing.T) {
	s, st := service(t)
	testkit.NoError(t, st.ReplaceFile(ctx, store.KindAttendance, "bcc.xls", nil))
	testkit.Eq(t, "file", state(t, s).Empty, false)
}

func TestResetBringsBackTheFactoryState(t *testing.T) {
	s, st := service(t)
	for _, part := range sample.Parts {
		testkit.NoError(t, s.Seed(ctx, part))
	}
	testkit.NoError(t, s.Reset(ctx))
	testkit.Eq(t, "state", state(t, s), State{Empty: true})
	testkit.Eq(t, "departments", len(testkit.Must(st.Departments(ctx)).At(t)), 0)
	testkit.Eq(t, "holidays", len(testkit.Must(st.Holidays(ctx)).At(t)), 13)
}

var errBoom = errors.New("boom")

// failing fails the call named by on.
type failing struct {
	on string
	*store.Store
}

func (f failing) err(name string) error {
	if f.on == name {
		return errBoom
	}
	return nil
}

func (f failing) Reset(c context.Context) error {
	if err := f.err("reset"); err != nil {
		return err
	}
	return f.Store.Reset(c)
}
func (f failing) Fingerprint(c context.Context) (string, error) {
	if err := f.err("fingerprint"); err != nil {
		return "", err
	}
	return f.Store.Fingerprint(c)
}
func (f failing) Setting(c context.Context, k string) (string, bool, error) {
	if err := f.err("setting " + k); err != nil {
		return "", false, err
	}
	return f.Store.Setting(c, k)
}
func (f failing) PutSetting(c context.Context, k, v string) error {
	if err := f.err("put"); err != nil {
		return err
	}
	return f.Store.PutSetting(c, k, v)
}
func (f failing) Departments(c context.Context) ([]store.Department, error) {
	if err := f.err("departments"); err != nil {
		return nil, err
	}
	return f.Store.Departments(c)
}
func (f failing) Employees(c context.Context) ([]store.Employee, error) {
	if err := f.err("employees"); err != nil {
		return nil, err
	}
	return f.Store.Employees(c)
}
func (f failing) Holidays(c context.Context) ([]store.Holiday, error) {
	if err := f.err("holidays"); err != nil {
		return nil, err
	}
	return f.Store.Holidays(c)
}
func (f failing) FileInfo(c context.Context, k store.Kind) (store.File, error) {
	if err := f.err("fileinfo"); err != nil {
		return store.File{}, err
	}
	return f.Store.FileInfo(c, k)
}

type failingHolidays struct{}

func (failingHolidays) EnsureDefaults(context.Context) error { return errBoom }

func TestEveryFailureIsReturned(t *testing.T) {
	ok := func(context.Context, string) error { return nil }
	for _, on := range []string{"departments", "employees", "holidays", "setting rules", "fileinfo", "setting seed_fingerprint", "fingerprint"} {
		_, st := service(t)
		s := New(failing{on, st}, directory.NewHolidays(st), ok)
		testkit.NoError(t, st.PutSetting(ctx, fingerprintKey, "x"))
		_, err := s.State(ctx)
		testkit.ErrIs(t, "state "+on, err, errBoom)
	}
	_, st := service(t)
	testkit.ErrIs(t, "seed", New(st, directory.NewHolidays(st), func(context.Context, string) error { return errBoom }).Seed(ctx, "x"), errBoom)
	testkit.ErrIs(t, "fingerprint after seed", New(failing{"fingerprint", st}, nil, ok).Seed(ctx, "x"), errBoom)
	testkit.ErrIs(t, "remember", New(failing{"put", st}, nil, ok).Seed(ctx, "x"), errBoom)
	testkit.ErrIs(t, "reset", New(failing{"reset", st}, nil, ok).Reset(ctx), errBoom)
	testkit.ErrIs(t, "defaults", New(st, failingHolidays{}, ok).Reset(ctx), errBoom)
}

func TestAPersonWithoutADepartmentCountsAsData(t *testing.T) {
	s, st := service(t)
	testkit.Must(st.CreateEmployee(ctx, store.Employee{Name: "An", Salary: 1})).At(t)
	testkit.Eq(t, "state", state(t, s).Empty, false)
}
