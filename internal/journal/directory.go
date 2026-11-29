package journal

import (
	"context"
	"fmt"

	"github.com/jooservices/ot-manager/internal/store"
)

// deptName is the name of a department for the messages; "" when the person has none or it cannot be read.
func (s Store) deptName(ctx context.Context, id int64) string {
	d, err := s.Department(ctx, id)
	if err != nil {
		return ""
	}
	return d.Name
}

func label(e store.Employee) string {
	if e.Code == "" {
		return e.Name
	}
	return fmt.Sprintf("%s (%s)", e.Name, e.Code)
}

// CreateEmployee adds a person and logs it.
func (s Store) CreateEmployee(ctx context.Context, e store.Employee) (int64, error) {
	id, err := s.Store.CreateEmployee(ctx, e)
	if err != nil {
		return id, err
	}
	e.ID = id
	return id, s.Note(ctx, Create, Employee, label(e), fmt.Sprintf("Thêm nhân sự “%s”.", label(e)), nil, e)
}

// UpdateEmployee changes a person and logs what changed.
func (s Store) UpdateEmployee(ctx context.Context, e store.Employee) error {
	before, _ := s.Employee(ctx, e.ID) // a missing person makes the update itself fail below
	if err := s.Store.UpdateEmployee(ctx, e); err != nil {
		return err
	}
	var c changes
	c.text("tên", before.Name, e.Name)
	c.text("mã", before.Code, e.Code)
	c.text("phòng", s.deptName(ctx, before.DeptID), s.deptName(ctx, e.DeptID))
	c.number("lương", before.Salary, e.Salary)
	c.number("lương giờ", before.Hourly, e.Hourly)
	return s.Note(ctx, Update, Employee, label(e), fmt.Sprintf("Sửa nhân sự “%s”: %s.", label(e), c), before, e)
}

// DeleteEmployee removes a person and logs it.
func (s Store) DeleteEmployee(ctx context.Context, id int64) error {
	before, _ := s.Employee(ctx, id)
	if err := s.Store.DeleteEmployee(ctx, id); err != nil {
		return err
	}
	return s.Note(ctx, Delete, Employee, label(before), fmt.Sprintf("Xóa nhân sự “%s”.", label(before)), before, nil)
}

// CreateDepartment adds a department and logs it.
func (s Store) CreateDepartment(ctx context.Context, d store.Department) (int64, error) {
	id, err := s.Store.CreateDepartment(ctx, d)
	if err != nil {
		return id, err
	}
	d.ID = id
	return id, s.Note(ctx, Create, Department, d.Name, fmt.Sprintf("Thêm phòng “%s” (key %s).", d.Name, d.Key), nil, d)
}

// UpdateDepartment changes a department and logs what changed.
func (s Store) UpdateDepartment(ctx context.Context, d store.Department) error {
	before, _ := s.Department(ctx, d.ID)
	if err := s.Store.UpdateDepartment(ctx, d); err != nil {
		return err
	}
	var c changes
	c.text("tên", before.Name, d.Name)
	c.flag("nghỉ thứ Bảy", before.SatOff, d.SatOff)
	c.flag("nghỉ Chủ nhật", before.SunOff, d.SunOff)
	c.number("giới hạn OT ngày thường (phút)", before.OrdinaryCap, d.OrdinaryCap)
	return s.Note(ctx, Update, Department, d.Name, fmt.Sprintf("Sửa phòng “%s”: %s.", d.Name, c), before, d)
}

// DeleteDepartment removes a department and logs it.
func (s Store) DeleteDepartment(ctx context.Context, id int64) error {
	before, _ := s.Department(ctx, id)
	if err := s.Store.DeleteDepartment(ctx, id); err != nil {
		return err
	}
	return s.Note(ctx, Delete, Department, before.Name, fmt.Sprintf("Xóa phòng “%s”.", before.Name), before, nil)
}

// holiday finds the holiday on a day, if there is one.
func (s Store) holiday(ctx context.Context, day string) (store.Holiday, bool) {
	list, _ := s.Holidays(ctx)
	for _, h := range list {
		if h.Day == day {
			return h, true
		}
	}
	return store.Holiday{}, false
}

// SaveHoliday adds a holiday or renames the one on the same day, and logs it.
func (s Store) SaveHoliday(ctx context.Context, h store.Holiday) error {
	before, existed := s.holiday(ctx, h.Day)
	if err := s.Store.SaveHoliday(ctx, h); err != nil {
		return err
	}
	if !existed {
		return s.Note(ctx, Create, Holiday, vnDay(h.Day), fmt.Sprintf("Thêm ngày lễ %s “%s”.", vnDay(h.Day), h.Name), nil, h)
	}
	var c changes
	c.text("tên", before.Name, h.Name)
	return s.Note(ctx, Update, Holiday, vnDay(h.Day), fmt.Sprintf("Sửa ngày lễ %s: %s.", vnDay(h.Day), c), before, h)
}

// DeleteHoliday removes the holiday on a day and logs it.
func (s Store) DeleteHoliday(ctx context.Context, day string) error {
	before, _ := s.holiday(ctx, day)
	if err := s.Store.DeleteHoliday(ctx, day); err != nil {
		return err
	}
	return s.Note(ctx, Delete, Holiday, vnDay(day), fmt.Sprintf("Xóa ngày lễ %s “%s”.", vnDay(day), before.Name), before, nil)
}
