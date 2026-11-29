package directory

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/store"
)

var ctx = context.Background()

func open(t *testing.T) *store.Store {
	t.Helper()
	s, err := store.Open(ctx, ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func closed(t *testing.T) *store.Store {
	t.Helper()
	s := open(t)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	return s
}

func must[T any](t *testing.T) func(T, error) T {
	t.Helper()
	return func(v T, err error) T {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
}

func wantValidation(t *testing.T, name string, err error) {
	t.Helper()
	if !IsValidation(err) {
		t.Errorf("%s: expected a validation error, got %v", name, err)
	}
}

func TestIsValidation(t *testing.T) {
	if IsValidation(errors.New("x")) || !IsValidation(ValidationError("x")) || ValidationError("msg").Error() != "msg" {
		t.Fatal("IsValidation / Error")
	}
}

func newDepartment(t *testing.T, svc Departments, name, key string) store.Department {
	t.Helper()
	return must[store.Department](t)(svc.Create(ctx, DepartmentInput{Name: name, Key: key}))
}

func TestDepartmentCreateNormalisesInput(t *testing.T) {
	svc := NewDepartments(open(t))
	d := must[store.Department](t)(svc.Create(ctx, DepartmentInput{Name: " Phòng ABC ", Key: "abc", SunOff: true}))
	if d.Key != "ABC" || d.Name != "Phòng ABC" || !d.SunOff || d.ID == 0 {
		t.Fatalf("created = %+v", d)
	}
}

func TestDepartmentCreateRefusesBadInput(t *testing.T) {
	svc := NewDepartments(open(t))
	newDepartment(t, svc, "Phòng ABC", "ABC")
	_, err := svc.Create(ctx, DepartmentInput{Name: "", Key: "XYZ"})
	wantValidation(t, "empty name", err)
	_, err = svc.Create(ctx, DepartmentInput{Name: "Phòng", Key: "AB"})
	wantValidation(t, "short key", err)
	_, err = svc.Create(ctx, DepartmentInput{Name: "Khác", Key: "ABC"})
	wantValidation(t, "duplicate key", err)
}

func TestDepartmentUpdateKeepsTheKey(t *testing.T) {
	svc := NewDepartments(open(t))
	d := newDepartment(t, svc, "Phòng ABC", "ABC")
	u := must[store.Department](t)(svc.Update(ctx, d.ID, DepartmentInput{Name: "Phòng ABC mới", Key: "ZZZ", SatOff: true}))
	if u.Name != "Phòng ABC mới" || u.Key != "ABC" || !u.SatOff || u.SunOff {
		t.Fatalf("updated = %+v", u)
	}
}

func TestDepartmentUpdateRefusesBadInput(t *testing.T) {
	svc := NewDepartments(open(t))
	d := newDepartment(t, svc, "Phòng ABC", "ABC")
	other := newDepartment(t, svc, "Phòng XYZ", "XYZ")
	_, err := svc.Update(ctx, d.ID, DepartmentInput{Name: " "})
	wantValidation(t, "empty name", err)
	_, err = svc.Update(ctx, other.ID, DepartmentInput{Name: "phòng abc"})
	wantValidation(t, "duplicate name", err)
	if _, err := svc.Update(ctx, 99, DepartmentInput{Name: "x"}); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("update missing: %v", err)
	}
}

func TestDepartmentDeleteNeedsNoPeople(t *testing.T) {
	st := open(t)
	svc := NewDepartments(st)
	d := newDepartment(t, svc, "Phòng ABC", "ABC")
	other := newDepartment(t, svc, "Phòng XYZ", "XYZ")
	must[store.Employee](t)(NewEmployees(st).Create(ctx, EmployeeInput{Name: "An", DeptID: d.ID}))
	wantValidation(t, "delete with people", svc.Delete(ctx, d.ID))
	if err := svc.Delete(ctx, other.ID); err != nil {
		t.Fatal(err)
	}
	list := must[[]DepartmentView](t)(svc.List(ctx))
	if len(list) != 1 || list[0].People != 1 {
		t.Fatalf("list = %+v", list)
	}
}

func TestSuggestKey(t *testing.T) {
	st := open(t)
	svc := NewDepartments(st)
	cases := []struct{ name, want string }{
		{"Phòng ABC", "ABC"},
		{"Phòng Kế toán tổng hợp", "KTTH"},
		{"Bảo trì", "BTA"},
		{"Ban Giám đốc điều hành cấp cao", "GDDH"},
		{"Phòng", ""},
		{"", ""},
		{"Kho vận", "KVH"},
	}
	for _, c := range cases {
		if got := must[string](t)(svc.SuggestKey(ctx, c.name)); got != c.want {
			t.Errorf("SuggestKey(%q) = %q, want %q", c.name, got, c.want)
		}
	}
	must[store.Department](t)(svc.Create(ctx, DepartmentInput{Name: "Một", Key: "ABC"}))
	if got := must[string](t)(svc.SuggestKey(ctx, "Phòng ABC")); got != "ABCA" {
		t.Errorf("taken key must get a letter: %q", got)
	}
	if got := uniqueKey("AB", map[string]bool{"AB": true}); got != "AB" {
		t.Errorf("a too-short key is left alone: %q", got)
	}
	all := map[string]bool{"ABC": true}
	for c := 'A'; c <= 'Z'; c++ {
		all["ABC"+string(c)] = true
	}
	if got := uniqueKey("ABC", all); got != "ABCZ" {
		t.Errorf("when every letter is taken the search ends: %q", got)
	}
}

func TestDepartmentsReportStoreErrors(t *testing.T) {
	svc := NewDepartments(closed(t))
	if _, err := svc.List(ctx); err == nil {
		t.Error("list")
	}
	if _, err := svc.Create(ctx, DepartmentInput{Name: "A", Key: "ABC"}); err == nil || IsValidation(err) {
		t.Errorf("create: %v", err)
	}
	if _, err := svc.Update(ctx, 1, DepartmentInput{Name: "A"}); err == nil {
		t.Error("update")
	}
	if err := svc.Delete(ctx, 1); err == nil {
		t.Error("delete")
	}
	if _, err := svc.SuggestKey(ctx, "A"); err == nil {
		t.Error("suggest")
	}
	half := NewDepartments(failEmployees{open(t)})
	if _, err := half.List(ctx); err == nil {
		t.Error("list must report an employee read failure")
	}
}

// failEmployees reads departments fine but cannot read employees.
type failEmployees struct{ *store.Store }

func (failEmployees) Employees(context.Context) ([]store.Employee, error) {
	return nil, errors.New("employees unreadable")
}

func TestHourlyRate(t *testing.T) {
	if got := HourlyRate(store.Employee{Salary: 20_000_000}, 200); got != 100_000 {
		t.Errorf("derived = %v", got)
	}
	if got := HourlyRate(store.Employee{Salary: 20_000_000, Hourly: 90_000}, 200); got != 90_000 {
		t.Errorf("manual = %v", got)
	}
}

type staff struct {
	svc      Employees
	abc, xyz store.Department
}

func newStaff(t *testing.T) staff {
	t.Helper()
	st := open(t)
	deps := NewDepartments(st)
	return staff{NewEmployees(st), newDepartment(t, deps, "Phòng ABC", "ABC"), newDepartment(t, deps, "Phòng XYZ", "XYZ")}
}

func (f staff) hire(t *testing.T, name string, dept int64) store.Employee {
	t.Helper()
	return must[store.Employee](t)(f.svc.Create(ctx, EmployeeInput{Name: name, DeptID: dept}))
}

func TestEmployeeCreateIssuesCodesPerDepartment(t *testing.T) {
	f := newStaff(t)
	a := must[store.Employee](t)(f.svc.Create(ctx, EmployeeInput{Name: " An ", DeptID: f.abc.ID, Salary: 20_000_000}))
	b := f.hire(t, "Bình", f.abc.ID)
	free := f.hire(t, "Chưa phòng", 0)
	if a.Code != "ABC001" || b.Code != "ABC002" || a.Name != "An" || free.Code != "" || free.DeptID != 0 {
		t.Fatalf("created = %+v %+v %+v", a, b, free)
	}
}

func TestEmployeeFirstAssignmentGetsACode(t *testing.T) {
	f := newStaff(t)
	free := f.hire(t, "Chưa phòng", 0)
	assigned := must[store.Employee](t)(f.svc.Update(ctx, free.ID, EmployeeInput{Name: "Chưa phòng", DeptID: f.xyz.ID, Salary: 5}))
	if assigned.Code != "XYZ001" || len(assigned.OldCodes) != 0 {
		t.Fatalf("assigned = %+v", assigned)
	}
}

func TestEmployeeMoveIssuesANewCodeAndKeepsTheOld(t *testing.T) {
	f := newStaff(t)
	a := f.hire(t, "An", f.abc.ID)
	moved := must[store.Employee](t)(f.svc.Update(ctx, a.ID, EmployeeInput{Name: "An", DeptID: f.xyz.ID, Hourly: 95_000}))
	if moved.Code != "XYZ001" || len(moved.OldCodes) != 1 || moved.OldCodes[0] != "ABC001" || moved.Hourly != 95_000 {
		t.Fatalf("moved = %+v", moved)
	}
	same := must[store.Employee](t)(f.svc.Update(ctx, moved.ID, EmployeeInput{Name: "An Đổi tên", DeptID: f.xyz.ID}))
	if same.Code != "XYZ001" || same.Name != "An Đổi tên" {
		t.Fatalf("renamed = %+v", same)
	}
}

func TestEmployeeRefusesBadInput(t *testing.T) {
	f := newStaff(t)
	a := f.hire(t, "An", f.abc.ID)
	_, err := f.svc.Update(ctx, a.ID, EmployeeInput{Name: "An", DeptID: 0})
	wantValidation(t, "remove department", err)
	_, err = f.svc.Create(ctx, EmployeeInput{Name: ""})
	wantValidation(t, "empty name", err)
	_, err = f.svc.Create(ctx, EmployeeInput{Name: "x", Salary: -1})
	wantValidation(t, "negative salary", err)
	_, err = f.svc.Create(ctx, EmployeeInput{Name: "x", Hourly: -1})
	wantValidation(t, "negative hourly", err)
	_, err = f.svc.Update(ctx, a.ID, EmployeeInput{Name: "", DeptID: f.abc.ID})
	wantValidation(t, "update empty name", err)
}

func TestEmployeeMissingReferencesAreNotFound(t *testing.T) {
	f := newStaff(t)
	b := f.hire(t, "Bình", f.abc.ID)
	_, err := f.svc.Update(ctx, 99, EmployeeInput{Name: "x"})
	if !errors.Is(err, store.ErrNotFound) {
		t.Errorf("update missing: %v", err)
	}
	_, err = f.svc.Create(ctx, EmployeeInput{Name: "x", DeptID: 99})
	if !errors.Is(err, store.ErrNotFound) {
		t.Errorf("missing department: %v", err)
	}
	_, err = f.svc.Update(ctx, b.ID, EmployeeInput{Name: "x", DeptID: 99})
	if !errors.Is(err, store.ErrNotFound) {
		t.Errorf("move to a missing department: %v", err)
	}
}

func TestEmployeeListAndDelete(t *testing.T) {
	f := newStaff(t)
	f.hire(t, "An", f.abc.ID)
	b := f.hire(t, "Bình", f.abc.ID)
	f.hire(t, "Chưa phòng", 0)
	if list := must[[]store.Employee](t)(f.svc.List(ctx)); len(list) != 3 {
		t.Fatalf("list = %+v", list)
	}
	if err := f.svc.Delete(ctx, b.ID); err != nil {
		t.Fatal(err)
	}
}

func TestEmployeesConflictAndStoreErrors(t *testing.T) {
	st := open(t)
	dept := must[store.Department](t)(NewDepartments(st).Create(ctx, DepartmentInput{Name: "Phòng ABC", Key: "ABC"}))
	svc := NewEmployees(st)
	// A code that collides with the next generated one.
	must[int64](t)(st.CreateEmployee(ctx, store.Employee{Code: "ABC001", Name: "Có sẵn"}))
	_, err := svc.Create(ctx, EmployeeInput{Name: "Trùng mã", DeptID: dept.ID})
	wantValidation(t, "create duplicate code", err)
	loose := must[store.Employee](t)(svc.Create(ctx, EmployeeInput{Name: "Tự do"}))
	must[int64](t)(st.CreateDepartment(ctx, store.Department{Key: "ZZZ", Name: "Z", Seq: 0}))
	// Moving the loose employee gets ABC002 (ABC001 was used by the failed create); make that code taken first.
	must[int64](t)(st.CreateEmployee(ctx, store.Employee{Code: "ABC002", Name: "Giữ mã"}))
	_, err = svc.Update(ctx, loose.ID, EmployeeInput{Name: "Tự do", DeptID: dept.ID})
	wantValidation(t, "update duplicate code", err)

	dead := NewEmployees(closed(t))
	if _, err := dead.List(ctx); err == nil {
		t.Error("list")
	}
	if _, err := dead.Create(ctx, EmployeeInput{Name: "a", DeptID: 1}); err == nil {
		t.Error("create with department")
	}
	if _, err := dead.Create(ctx, EmployeeInput{Name: "a"}); err == nil {
		t.Error("create")
	}
	if err := dead.Delete(ctx, 1); err == nil {
		t.Error("delete")
	}
	seqFails := NewEmployees(noSeq{st})
	if _, err := seqFails.Create(ctx, EmployeeInput{Name: "a", DeptID: dept.ID}); err == nil {
		t.Error("a failing sequence must be reported")
	}
}

// noSeq reads fine but cannot issue the next running number.
type noSeq struct{ *store.Store }

func (noSeq) NextDepartmentSeq(context.Context, int64) (int64, error) {
	return 0, errors.New("sequence unavailable")
}

func TestHolidays(t *testing.T) {
	st := open(t)
	svc := NewHolidays(st)
	if err := svc.EnsureDefaults(ctx); err != nil {
		t.Fatal(err)
	}
	if got := must[[]store.Holiday](t)(svc.List(ctx)); len(got) != 13 || got[12].Day != "2026-11-24" {
		t.Fatalf("defaults = %+v", got)
	}
	if err := svc.Delete(ctx, "2026-11-24"); err != nil {
		t.Fatal(err)
	}
	if err := svc.EnsureDefaults(ctx); err != nil {
		t.Fatal(err)
	}
	if got := must[[]store.Holiday](t)(svc.List(ctx)); len(got) != 12 {
		t.Fatalf("a deleted default must stay deleted, got %d", len(got))
	}
	h := must[store.Holiday](t)(svc.Save(ctx, "2026-12-25", "Giáng sinh"))
	if h.Src != "Thêm tay" {
		t.Fatalf("holiday = %+v", h)
	}
	_, err := svc.Save(ctx, "25/12/2026", "x")
	wantValidation(t, "bad day", err)
	_, err = svc.Save(ctx, "2026-12-26", "")
	wantValidation(t, "empty name", err)
}

func TestHolidayRanges(t *testing.T) {
	svc := NewHolidays(open(t))
	if n := must[int](t)(svc.SaveRange(ctx, "2026-02-16", "2026-02-20", "Tết")); n != 5 {
		t.Fatalf("range saved %d days", n)
	}
	cases := []struct{ from, to, name string }{
		{"x", "2026-02-20", "a"}, {"2026-02-16", "y", "a"}, {"2026-02-20", "2026-02-16", "a"}, {"2026-01-01", "2026-03-01", "a"}, {"2026-02-16", "2026-02-17", ""},
	}
	for _, c := range cases {
		if _, err := svc.SaveRange(ctx, c.from, c.to, c.name); !IsValidation(err) {
			t.Errorf("%+v: %v", c, err)
		}
	}
}

func TestHolidaysReportStoreErrors(t *testing.T) {
	svc := NewHolidays(closed(t))
	if err := svc.EnsureDefaults(ctx); err == nil {
		t.Error("ensure defaults")
	}
	if _, err := svc.List(ctx); err == nil {
		t.Error("list")
	}
	if _, err := svc.Save(ctx, "2026-01-01", "x"); err == nil {
		t.Error("save")
	}
	if _, err := svc.SaveRange(ctx, "2026-01-01", "2026-01-02", "x"); err == nil {
		t.Error("save range")
	}
	if err := svc.Delete(ctx, "2026-01-01"); err == nil {
		t.Error("delete")
	}
	failing := NewHolidays(failSave{open(t)})
	if err := failing.EnsureDefaults(ctx); err == nil {
		t.Error("a failing save while seeding must be reported")
	}
}

type failSave struct{ *store.Store }

func (failSave) SaveHoliday(context.Context, store.Holiday) error { return errors.New("write failed") }

func TestEnsureNamedAddsOnlyTheDepartmentsThatDoNotExist(t *testing.T) {
	svc := NewDepartments(open(t))
	must[store.Department](t)(svc.Create(ctx, DepartmentInput{Name: "Phòng Bảo trì", Key: "BTR"}))
	created := must[[]string](t)(svc.EnsureNamed(ctx, []string{"BẢO TRÌ", " Kế toán ", "", "KẾ TOÁN", "Ban Điều hành"}))
	if len(created) != 2 || created[0] != "Kế toán" || created[1] != "Ban Điều hành" {
		t.Fatalf("created = %v", created)
	}
	list := must[[]DepartmentView](t)(svc.List(ctx))
	if len(list) != 3 || list[1].SunOff != true || list[1].SatOff {
		t.Errorf("departments = %+v", list)
	}
	if again := must[[]string](t)(svc.EnsureNamed(ctx, []string{"kế toán"})); len(again) != 0 {
		t.Errorf("a second run must add nothing, added %v", again)
	}
}

// failNth fails the n-th department read and the creation of a department.
type failNth struct {
	*store.Store
	reads, failAt int
}

func (f *failNth) Departments(c context.Context) ([]store.Department, error) {
	f.reads++
	if f.reads == f.failAt {
		return nil, errors.New("departments unreadable")
	}
	return f.Store.Departments(c)
}

func TestEnsureNamedReportsFailures(t *testing.T) {
	if _, err := NewDepartments(&failNth{Store: open(t), failAt: 1}).EnsureNamed(ctx, []string{"Kế toán"}); err == nil {
		t.Error("an unreadable list must be reported")
	}
	if _, err := NewDepartments(&failNth{Store: open(t), failAt: 2}).EnsureNamed(ctx, []string{"Kế toán"}); err == nil {
		t.Error("a key that cannot be suggested must be reported")
	}
	created, err := NewDepartments(open(t)).EnsureNamed(ctx, []string{"An", "123", "BT"})
	if err != nil || len(created) != 3 {
		t.Errorf("names too short for a key still get one: %v %v", created, err)
	}
	if _, err := NewDepartments(noCreate{open(t)}).EnsureNamed(ctx, []string{"Kế toán"}); err == nil {
		t.Error("a store that cannot create must be reported")
	}
}

// noCreate reads departments but cannot add one.
type noCreate struct{ *store.Store }

func (noCreate) CreateDepartment(context.Context, store.Department) (int64, error) {
	return 0, errors.New("no write")
}

func TestEmployeeLimitsAndDuplicateNames(t *testing.T) {
	f := newStaff(t)
	a := f.hire(t, "Đặng Thu Hoa", f.abc.ID)
	for name, in := range map[string]EmployeeInput{
		"long name":        {Name: strings.Repeat("x", 101)},
		"huge salary":      {Name: "x", Salary: 1_000_000_001},
		"huge hourly":      {Name: "x", Hourly: 10_000_001},
		"hourly > salary":  {Name: "x", Salary: 1_000_000, Hourly: 1_000_001},
		"same name":        {Name: "ĐẶNG THU HOA"},
		"same name, other": {Name: "  dang thu hoa "},
	} {
		_, err := f.svc.Create(ctx, in)
		wantValidation(t, name, err)
	}
	_, err := f.svc.Create(ctx, EmployeeInput{Name: "Bình", Salary: 1_000_000, Hourly: 1_000_000})
	if err != nil {
		t.Errorf("an hourly pay equal to the salary is allowed: %v", err)
	}
	if _, err := f.svc.Update(ctx, a.ID, EmployeeInput{Name: "Đặng Thu Hoa", DeptID: f.abc.ID}); err != nil {
		t.Errorf("a person may keep their own name: %v", err)
	}
	_, err = f.svc.Update(ctx, a.ID, EmployeeInput{Name: "Bình", DeptID: f.abc.ID})
	wantValidation(t, "taking another person's name", err)
	if msg := err.Error(); !strings.Contains(msg, "Bình") {
		t.Errorf("message = %q", msg)
	}
	f.hire(t, "Chi", 0)
	_, err = f.svc.Create(ctx, EmployeeInput{Name: "Chi"})
	if msg := err.Error(); strings.Contains(msg, "(") {
		t.Errorf("a person without a code is named without one: %q", msg)
	}
	dead := NewEmployees(closed(t))
	if _, err := dead.Create(ctx, EmployeeInput{Name: "x"}); err == nil || IsValidation(err) {
		t.Errorf("an unreadable list is reported as it is: %v", err)
	}
}

func TestDepartmentCapOfOrdinaryDays(t *testing.T) {
	svc := NewDepartments(open(t))
	d, err := svc.Create(ctx, DepartmentInput{Name: "Bảo trì", Key: "BTR", OrdinaryCap: 240})
	if err != nil || d.OrdinaryCap != 240 {
		t.Fatalf("created = %+v, %v", d, err)
	}
	u, err := svc.Update(ctx, d.ID, DepartmentInput{Name: "Bảo trì", OrdinaryCap: 0})
	if err != nil || u.OrdinaryCap != 0 {
		t.Fatalf("updated = %+v, %v", u, err)
	}
	_, err = svc.Create(ctx, DepartmentInput{Name: "Kho", Key: "KHO", OrdinaryCap: 24*60 + 1})
	wantValidation(t, "create over 24 hours", err)
	_, err = svc.Update(ctx, d.ID, DepartmentInput{Name: "Bảo trì", OrdinaryCap: -1})
	wantValidation(t, "update negative", err)
}
