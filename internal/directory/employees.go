package directory

import (
	"context"
	"fmt"
	"strings"

	"github.com/jooservices/ot-manager/internal/store"
)

// EmployeeStore is what the employee service needs from the repository.
type EmployeeStore interface {
	Employees(ctx context.Context) ([]store.Employee, error)
	Employee(ctx context.Context, id int64) (store.Employee, error)
	CreateEmployee(ctx context.Context, e store.Employee) (int64, error)
	UpdateEmployee(ctx context.Context, e store.Employee) error
	DeleteEmployee(ctx context.Context, id int64) error
	Department(ctx context.Context, id int64) (store.Department, error)
	NextDepartmentSeq(ctx context.Context, id int64) (int64, error)
}

// EmployeeInput is what the user enters for a person. DeptID 0 means no department yet; Hourly 0 means derived from Salary.
type EmployeeInput struct {
	Name   string `json:"name"`
	DeptID int64  `json:"deptId"`
	Salary int64  `json:"salary"`
	Hourly int64  `json:"hourly"`
}

// Employees is the employee service.
type Employees struct{ st EmployeeStore }

// NewEmployees builds the service over a store.
func NewEmployees(st EmployeeStore) Employees { return Employees{st: st} }

// HourlyRate is the pay for one hour: the manual rate, or the monthly salary divided by the standard hours.
func HourlyRate(e store.Employee, standardHours float64) float64 {
	if e.Hourly > 0 {
		return float64(e.Hourly)
	}
	return float64(e.Salary) / standardHours
}

// List returns every employee.
func (s Employees) List(ctx context.Context) ([]store.Employee, error) { return s.st.Employees(ctx) }

func (in EmployeeInput) check() error {
	if strings.TrimSpace(in.Name) == "" {
		return ValidationError("Nhập họ và tên.")
	}
	if in.Salary < 0 || in.Hourly < 0 {
		return ValidationError("Lương không được âm.")
	}
	return nil
}

// assign gives the employee a code from the department key and the next running number.
func (s Employees) assign(ctx context.Context, e *store.Employee, deptID int64) error {
	d, err := s.st.Department(ctx, deptID)
	if err != nil {
		return err
	}
	seq, err := s.st.NextDepartmentSeq(ctx, deptID)
	if err != nil {
		return err
	}
	e.DeptID, e.Code = d.ID, fmt.Sprintf("%s%03d", d.Key, seq)
	return nil
}

// Create adds a person. Having a department gives the person a code.
func (s Employees) Create(ctx context.Context, in EmployeeInput) (store.Employee, error) {
	if err := in.check(); err != nil {
		return store.Employee{}, err
	}
	e := store.Employee{Name: strings.TrimSpace(in.Name), Salary: in.Salary, Hourly: in.Hourly, OldCodes: []string{}}
	if in.DeptID != 0 {
		if err := s.assign(ctx, &e, in.DeptID); err != nil {
			return store.Employee{}, err
		}
	}
	id, err := s.st.CreateEmployee(ctx, e)
	e.ID = id
	return e, explain(err, "Mã nhân sự đã tồn tại.", "")
}

// Update changes a person. Moving to another department takes effect at once and issues a new code; the old code is kept.
func (s Employees) Update(ctx context.Context, id int64, in EmployeeInput) (store.Employee, error) {
	if err := in.check(); err != nil {
		return store.Employee{}, err
	}
	e, err := s.st.Employee(ctx, id)
	if err != nil {
		return store.Employee{}, err
	}
	e.Name, e.Salary, e.Hourly = strings.TrimSpace(in.Name), in.Salary, in.Hourly
	if err := s.move(ctx, &e, in.DeptID); err != nil {
		return store.Employee{}, err
	}
	return e, explain(s.st.UpdateEmployee(ctx, e), "Mã nhân sự đã tồn tại.", "")
}

// move applies a department change to e.
func (s Employees) move(ctx context.Context, e *store.Employee, deptID int64) error {
	switch {
	case deptID == e.DeptID:
		return nil
	case deptID == 0:
		return ValidationError("Không thể bỏ phòng của nhân sự. Hãy chuyển sang phòng khác.")
	case e.DeptID == 0:
		return s.assign(ctx, e, deptID)
	}
	old := e.Code
	if err := s.assign(ctx, e, deptID); err != nil {
		return err
	}
	e.OldCodes = append(e.OldCodes, old)
	return nil
}

// Delete removes a person.
func (s Employees) Delete(ctx context.Context, id int64) error { return s.st.DeleteEmployee(ctx, id) }
