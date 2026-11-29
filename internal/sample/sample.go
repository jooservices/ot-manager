// Package sample loads the embedded demonstration data: nine departments, 45 people, 460 approved OT
// registrations and 6,885 attendance records for July to November 2026. Everything in it is made up.
package sample

import (
	"context"
	_ "embed" // the data file is part of the binary
	"encoding/json"
	"errors"
	"fmt"
	"math"

	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/store"
)

//go:embed sample.json
var embedded []byte

// File names the sample data is stored under, as the real files are called.
const (
	OvertimeFile   = "1 DS KY OT.xls"
	AttendanceFile = "2 BCC.xls"
)

type department struct {
	Key    string `json:"key"`
	Name   string `json:"name"`
	SatOff bool   `json:"satOff"`
	SunOff bool   `json:"sunOff"`
	Seq    int    `json:"seq"` // the highest running number already used
}

type employee struct {
	Code   string   `json:"code"`
	Name   string   `json:"name"`
	Dept   int      `json:"dept"` // 1-based position in the department list
	Salary int64    `json:"salary"`
	Hourly *float64 `json:"hourly"`
}

type data struct {
	Departments []department `json:"departments"`
	Employees   []employee   `json:"employees"`
	Overtime    [][]any      `json:"overtime"`
	Groups      []string     `json:"groups"`
	Attendance  [][]any      `json:"attendance"` // compact: code, name, date, weekday, shift, symbol, in, out, worked, OT day, OT night, group
}

// Store is the part of the repository the loader writes to.
type Store interface {
	Reset(ctx context.Context) error
	CreateDepartment(ctx context.Context, d store.Department) (int64, error)
	NextDepartmentSeq(ctx context.Context, id int64) (int64, error)
	CreateEmployee(ctx context.Context, e store.Employee) (int64, error)
}

// Holidays seeds the statutory holidays.
type Holidays interface {
	EnsureDefaults(ctx context.Context) error
}

// Importer stores a validated Excel file.
type Importer interface {
	Import(ctx context.Context, kind store.Kind, name string, cells [][]any) (fileimport.Report, error)
}

// unmarshal is a seam so that a damaged data file can be tested.
var unmarshal = json.Unmarshal

type loader struct {
	st    Store
	hol   Holidays
	imp   Importer
	d     data
	depts []int64 // database ids, in the order of d.Departments
}

// Load replaces everything in the store with the sample data.
func Load(ctx context.Context, st Store, hol Holidays, imp Importer) error {
	l := &loader{st: st, hol: hol, imp: imp}
	if err := unmarshal(embedded, &l.d); err != nil {
		return fmt.Errorf("sample data: %w", err)
	}
	for _, step := range []func(context.Context) error{l.st.Reset, l.hol.EnsureDefaults, l.departments, l.employees, l.overtime, l.attendance} {
		if err := step(ctx); err != nil {
			return err
		}
	}
	return nil
}

// departments creates the departments and brings each running number up to the last one used.
func (l *loader) departments(ctx context.Context) error {
	for _, d := range l.d.Departments {
		id, err := l.st.CreateDepartment(ctx, store.Department{Key: d.Key, Name: d.Name, SatOff: d.SatOff, SunOff: d.SunOff})
		if err != nil {
			return err
		}
		for range d.Seq {
			if _, err := l.st.NextDepartmentSeq(ctx, id); err != nil {
				return err
			}
		}
		l.depts = append(l.depts, id)
	}
	return nil
}

func (l *loader) employees(ctx context.Context) error {
	for _, e := range l.d.Employees {
		hourly := int64(0)
		if e.Hourly != nil {
			hourly = int64(math.Round(*e.Hourly))
		}
		if _, err := l.st.CreateEmployee(ctx, store.Employee{Code: e.Code, Name: e.Name, DeptID: l.depts[e.Dept-1], Salary: e.Salary, Hourly: hourly}); err != nil {
			return err
		}
	}
	return nil
}

var errRefused = errors.New("sample file refused")

func (l *loader) importFile(ctx context.Context, kind store.Kind, name string, rows [][]any) error {
	header := make([]any, len(fileimport.Columns(kind)))
	for i, c := range fileimport.Columns(kind) {
		header[i] = c
	}
	report, err := l.imp.Import(ctx, kind, name, append([][]any{header}, rows...))
	if err != nil {
		return err
	}
	if len(report.Errors) > 0 {
		return fmt.Errorf("%w: %s: %s", errRefused, name, report.Errors[0])
	}
	return nil
}

func (l *loader) overtime(ctx context.Context) error {
	return l.importFile(ctx, store.KindOvertime, OvertimeFile, l.d.Overtime)
}

func (l *loader) attendance(ctx context.Context) error {
	return l.importFile(ctx, store.KindAttendance, AttendanceFile, l.attendanceRows())
}

// zeroColumns are the attendance columns the report fills with 0 when they carry nothing.
func zeroColumns() []int {
	cols := []int{13, 14, 15, 16, 17, 51, 52, 53}
	for k := 31; k <= 48; k++ {
		cols = append(cols, k)
	}
	return cols
}

// attendanceRows expands the compact records to the 54 columns of the report, each department under its heading.
func (l *loader) attendanceRows() [][]any {
	counts := make([]int, len(l.d.Groups))
	for _, c := range l.d.Attendance {
		counts[int(c[11].(float64))]++
	}
	var rows [][]any
	last := -1
	for _, c := range l.d.Attendance {
		g := int(c[11].(float64))
		if g != last {
			rows = append(rows, []any{fmt.Sprintf("%s (Tổng số records: %d)", l.d.Groups[g], counts[g])})
			last = g
		}
		rows = append(rows, expand(c))
	}
	return rows
}

func expand(c []any) []any {
	row := make([]any, len(fileimport.Columns(store.KindAttendance)))
	for i := range row {
		row[i] = ""
	}
	for _, k := range zeroColumns() {
		row[k] = 0.0
	}
	for from, to := range map[int]int{0: 0, 1: 1, 2: 2, 3: 3, 4: 5, 5: 6, 6: 7, 7: 8, 8: 10, 9: 11, 10: 12} {
		row[to] = c[from]
	}
	return row
}
