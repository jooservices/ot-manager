package store

import (
	"context"
	"database/sql"
	"strings"

	"github.com/jooservices/ot-manager/internal/store/sqlcgen"
)

// Department is a group of people with its own weekly rest days. Key starts every employee code.
type Department struct {
	ID     int64  `json:"id"`
	Key    string `json:"key"`
	Name   string `json:"name"`
	SatOff bool   `json:"satOff"`
	SunOff bool   `json:"sunOff"`
	Seq    int64  `json:"seq"`
	// OrdinaryCap is the daily cap on overtime of an ordinary day in minutes for this department; 0 uses the rule.
	OrdinaryCap int64 `json:"ordinaryCap"`
}

// Employee is a person. Code is empty until the person has a department; Hourly is 0 when the pay per hour is derived from Salary.
type Employee struct {
	ID       int64    `json:"id"`
	Code     string   `json:"code"`
	Name     string   `json:"name"`
	DeptID   int64    `json:"deptId"`
	Salary   int64    `json:"salary"`
	Hourly   int64    `json:"hourly"`
	OldCodes []string `json:"oldCodes"`
}

// Holiday is a public holiday on one day (YYYY-MM-DD). Src says where it came from.
type Holiday struct {
	Day  string `json:"day"`
	Name string `json:"name"`
	Src  string `json:"src"`
}

func b2i(b bool) int64 {
	if b {
		return 1
	}
	return 0
}

func department(d sqlcgen.Department) Department {
	return Department{ID: d.ID, Key: d.Key, Name: d.Name, SatOff: d.SatOff == 1, SunOff: d.SunOff == 1, Seq: d.Seq, OrdinaryCap: d.OrdinaryCap}
}

// Departments lists every department by id.
func (s *Store) Departments(ctx context.Context) ([]Department, error) {
	rows, err := s.q.ListDepartments(ctx)
	out := make([]Department, len(rows))
	for i, r := range rows {
		out[i] = department(r)
	}
	return out, err
}

// Department returns one department.
func (s *Store) Department(ctx context.Context, id int64) (Department, error) {
	d, err := s.q.GetDepartment(ctx, id)
	return department(d), translate(err)
}

// CreateDepartment adds a department and returns its id. The key and the name must be unique.
func (s *Store) CreateDepartment(ctx context.Context, d Department) (int64, error) {
	id, err := s.q.InsertDepartment(ctx, sqlcgen.InsertDepartmentParams{Key: d.Key, Name: d.Name, SatOff: b2i(d.SatOff), SunOff: b2i(d.SunOff), OrdinaryCap: d.OrdinaryCap})
	return id, translate(err)
}

// UpdateDepartment changes the name, the rest days and the overtime cap; the key never changes.
func (s *Store) UpdateDepartment(ctx context.Context, d Department) error {
	return affected(s.q.UpdateDepartment(ctx, sqlcgen.UpdateDepartmentParams{Name: d.Name, SatOff: b2i(d.SatOff), SunOff: b2i(d.SunOff), OrdinaryCap: d.OrdinaryCap, ID: d.ID}))
}

// NextDepartmentSeq returns the next running number of the department. A number is never reused.
func (s *Store) NextDepartmentSeq(ctx context.Context, id int64) (int64, error) {
	n, err := s.q.NextDepartmentSeq(ctx, id)
	return n, translate(err)
}

// DeleteDepartment removes a department that has no employee.
func (s *Store) DeleteDepartment(ctx context.Context, id int64) error {
	n, err := s.q.CountEmployeesInDepartment(ctx, sql.NullInt64{Int64: id, Valid: true})
	if err != nil {
		return err
	}
	if n > 0 {
		return ErrInUse
	}
	return affected(s.q.DeleteDepartment(ctx, id))
}

// splitCodes and joinCodes store the old codes of an employee as one comma-separated text; a code never contains a comma.
func splitCodes(v string) []string {
	if v == "" {
		return []string{} // never nil: it is sent to the browser as [] and not as null
	}
	return strings.Split(v, ",")
}

func employee(e sqlcgen.Employee) Employee {
	return Employee{ID: e.ID, Code: e.Code.String, Name: e.Name, DeptID: e.DeptID.Int64, Salary: e.Salary, Hourly: e.Hourly.Int64, OldCodes: splitCodes(e.OldCodes)}
}

func nullInt(v int64) sql.NullInt64 { return sql.NullInt64{Int64: v, Valid: v != 0} }

func employeeParams(e Employee) sqlcgen.InsertEmployeeParams {
	return sqlcgen.InsertEmployeeParams{
		Code: sql.NullString{String: e.Code, Valid: e.Code != ""}, Name: e.Name, DeptID: nullInt(e.DeptID),
		Salary: e.Salary, Hourly: nullInt(e.Hourly), OldCodes: strings.Join(e.OldCodes, ","),
	}
}

// Employees lists every employee by id.
func (s *Store) Employees(ctx context.Context) ([]Employee, error) {
	rows, err := s.q.ListEmployees(ctx)
	out := make([]Employee, len(rows))
	for i, r := range rows {
		out[i] = employee(r)
	}
	return out, err
}

// Employee returns one employee.
func (s *Store) Employee(ctx context.Context, id int64) (Employee, error) {
	e, err := s.q.GetEmployee(ctx, id)
	return employee(e), translate(err)
}

// CreateEmployee adds an employee and returns its id. A non-empty code must be unique.
func (s *Store) CreateEmployee(ctx context.Context, e Employee) (int64, error) {
	id, err := s.q.InsertEmployee(ctx, employeeParams(e))
	return id, translate(err)
}

// UpdateEmployee replaces every field of the employee with the given id.
func (s *Store) UpdateEmployee(ctx context.Context, e Employee) error {
	p := employeeParams(e)
	return affected(s.q.UpdateEmployee(ctx, sqlcgen.UpdateEmployeeParams{Code: p.Code, Name: p.Name, DeptID: p.DeptID, Salary: p.Salary, Hourly: p.Hourly, OldCodes: p.OldCodes, ID: e.ID}))
}

// DeleteEmployee removes an employee.
func (s *Store) DeleteEmployee(ctx context.Context, id int64) error {
	return affected(s.q.DeleteEmployee(ctx, id))
}

// Holidays lists every holiday by day.
func (s *Store) Holidays(ctx context.Context) ([]Holiday, error) {
	rows, err := s.q.ListHolidays(ctx)
	out := make([]Holiday, len(rows))
	for i, r := range rows {
		out[i] = Holiday{Day: r.Day, Name: r.Name, Src: r.Src}
	}
	return out, err
}

// SaveHoliday adds a holiday or renames the one on the same day.
func (s *Store) SaveHoliday(ctx context.Context, h Holiday) error {
	return s.q.UpsertHoliday(ctx, sqlcgen.UpsertHolidayParams{Day: h.Day, Name: h.Name, Src: h.Src})
}

// DeleteHoliday removes the holiday on a day.
func (s *Store) DeleteHoliday(ctx context.Context, day string) error {
	return affected(s.q.DeleteHoliday(ctx, day))
}
