package store

import (
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func newDept(t *testing.T, s *Store, key, name string) int64 {
	t.Helper()
	return testkit.Must(s.CreateDepartment(ctx, Department{Key: key, Name: name, SunOff: true})).At(t)
}

func TestDepartmentIsStoredWithItsRestDays(t *testing.T) {
	s := newStore(t)
	id := newDept(t, s, "BTR", "Bảo trì")
	d := testkit.Must(s.Department(ctx, id)).At(t)
	testkit.Eq(t, "rest days", [2]bool{d.SatOff, d.SunOff}, [2]bool{false, true})
	testkit.NoError(t, s.UpdateDepartment(ctx, Department{ID: id, Name: "Bảo trì 2", SatOff: true}))
	d = testkit.Must(s.Department(ctx, id)).At(t)
	testkit.Eq(t, "updated", [3]any{d.Name, d.Key, d.SatOff}, [3]any{"Bảo trì 2", "BTR", true})
}

func TestDepartmentKeyAndNameAreUnique(t *testing.T) {
	s := newStore(t)
	newDept(t, s, "BTR", "Bảo trì")
	_, err := s.CreateDepartment(ctx, Department{Key: "BTR", Name: "Khác"})
	testkit.ErrIs(t, "duplicate key", err, ErrConflict)
	_, err = s.CreateDepartment(ctx, Department{Key: "KHO", Name: "bảo trì"})
	testkit.ErrIs(t, "duplicate name, case insensitive", err, ErrConflict)
}

func TestDepartmentSequenceCountsUp(t *testing.T) {
	s := newStore(t)
	id := newDept(t, s, "BTR", "Bảo trì")
	testkit.Eq(t, "first", testkit.Must(s.NextDepartmentSeq(ctx, id)).At(t), int64(1))
	testkit.Eq(t, "second", testkit.Must(s.NextDepartmentSeq(ctx, id)).At(t), int64(2))
	_, err := s.NextDepartmentSeq(ctx, 99)
	testkit.ErrIs(t, "missing department", err, ErrNotFound)
}

func TestMissingDepartmentIsNotFound(t *testing.T) {
	s := newStore(t)
	_, err := s.Department(ctx, 99)
	testkit.ErrIs(t, "get", err, ErrNotFound)
	testkit.ErrIs(t, "update", s.UpdateDepartment(ctx, Department{ID: 99, Name: "x"}), ErrNotFound)
	testkit.ErrIs(t, "delete", s.DeleteDepartment(ctx, 99), ErrNotFound)
}

func TestDepartmentCanBeDeletedOnlyWithoutPeople(t *testing.T) {
	s := newStore(t)
	id := newDept(t, s, "BTR", "Bảo trì")
	testkit.Must(s.CreateEmployee(ctx, Employee{Code: "BTR001", Name: "An", DeptID: id, Salary: 1})).At(t)
	testkit.ErrIs(t, "with people", s.DeleteDepartment(ctx, id), ErrInUse)
	_, err := s.CreateEmployee(ctx, Employee{Name: "Bình", DeptID: 99, Salary: 1})
	testkit.ErrIs(t, "employee in a missing department", err, ErrInUse)
	empty := newDept(t, s, "KHO", "Kho")
	testkit.NoError(t, s.DeleteDepartment(ctx, empty))
}

func TestEmployeeWithoutDepartmentHasNoCode(t *testing.T) {
	s := newStore(t)
	e := testkit.Must(s.Employee(ctx, testkit.Must(s.CreateEmployee(ctx, Employee{Name: "Chưa phòng", Salary: 10})).At(t))).At(t)
	testkit.Eq(t, "code, dept, hourly", [3]any{e.Code, e.DeptID, e.Hourly}, [3]any{"", int64(0), int64(0)})
	testkit.Eq(t, "old codes", len(e.OldCodes), 0)
}

func TestEmployeeUpdateKeepsOldCodes(t *testing.T) {
	s := newStore(t)
	dept := newDept(t, s, "BTR", "Bảo trì")
	id := testkit.Must(s.CreateEmployee(ctx, Employee{Name: "An", Salary: 10})).At(t)
	testkit.NoError(t, s.UpdateEmployee(ctx, Employee{ID: id, Code: "BTR001", Name: "An", DeptID: dept, Salary: 10, Hourly: 55000, OldCodes: []string{"OLD001", "OLD002"}}))
	e := testkit.Must(s.Employee(ctx, id)).At(t)
	testkit.Eq(t, "stored", [4]any{e.Code, e.DeptID, e.Hourly, len(e.OldCodes)}, [4]any{"BTR001", dept, int64(55000), 2})
	all := testkit.Must(s.Employees(ctx)).At(t)
	testkit.Eq(t, "listed", len(all), 1)
}

func TestEmployeeCodeIsUnique(t *testing.T) {
	s := newStore(t)
	testkit.Must(s.CreateEmployee(ctx, Employee{Code: "BTR001", Name: "An", Salary: 1})).At(t)
	other := testkit.Must(s.CreateEmployee(ctx, Employee{Name: "Hai", Salary: 1})).At(t)
	testkit.ErrIs(t, "update", s.UpdateEmployee(ctx, Employee{ID: other, Code: "BTR001", Name: "Hai", Salary: 1}), ErrConflict)
}

func TestMissingEmployeeIsNotFound(t *testing.T) {
	s := newStore(t)
	_, err := s.Employee(ctx, 99)
	testkit.ErrIs(t, "get", err, ErrNotFound)
	testkit.ErrIs(t, "update", s.UpdateEmployee(ctx, Employee{ID: 99, Name: "x"}), ErrNotFound)
	testkit.ErrIs(t, "delete", s.DeleteEmployee(ctx, 99), ErrNotFound)
}

func TestEmployeeCanBeDeleted(t *testing.T) {
	s := newStore(t)
	id := testkit.Must(s.CreateEmployee(ctx, Employee{Name: "An", Salary: 1})).At(t)
	testkit.NoError(t, s.DeleteEmployee(ctx, id))
	testkit.ErrIs(t, "twice", s.DeleteEmployee(ctx, id), ErrNotFound)
}

func TestHolidayIsRenamedOnTheSameDay(t *testing.T) {
	s := newStore(t)
	testkit.NoError(t, s.SaveHoliday(ctx, Holiday{Day: "2026-09-02", Name: "Quốc khánh", Src: "law"}))
	testkit.NoError(t, s.SaveHoliday(ctx, Holiday{Day: "2026-09-02", Name: "Quốc khánh (đổi tên)", Src: "ignored"}))
	hs := testkit.Must(s.Holidays(ctx)).At(t)
	testkit.Eq(t, "count, name, source", [3]any{len(hs), hs[0].Name, hs[0].Src}, [3]any{1, "Quốc khánh (đổi tên)", "law"})
	testkit.NoError(t, s.DeleteHoliday(ctx, "2026-09-02"))
	testkit.ErrIs(t, "twice", s.DeleteHoliday(ctx, "2026-09-02"), ErrNotFound)
}
