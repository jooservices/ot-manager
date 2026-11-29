// Package sample adds the embedded demonstration data one part at a time: nine departments, 45 people, 460
// approved OT registrations and 6,885 attendance records for July to November 2026. Everything in it is made up.
package sample

import (
	"context"
	_ "embed" // the data file is part of the binary
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"strings"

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
	Key         string `json:"key"`
	Name        string `json:"name"`
	SatOff      bool   `json:"satOff"`
	SunOff      bool   `json:"sunOff"`
	OrdinaryCap int64  `json:"ordinaryCap"`
	Seq         int    `json:"seq"` // the highest running number already used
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

// Parts of the sample data, in the order they depend on each other.
const (
	PartDepartments = "departments"
	PartEmployees   = "employees"
	PartOvertime    = "ot"
	PartAttendance  = "bcc"
)

// Parts lists every part.
var Parts = []string{PartDepartments, PartEmployees, PartOvertime, PartAttendance}

// ErrUnknownPart is returned for a part that does not exist.
var ErrUnknownPart = errors.New("unknown sample part")

// Store is the part of the repository the loader uses.
type Store interface {
	Departments(ctx context.Context) ([]store.Department, error)
	Employees(ctx context.Context) ([]store.Employee, error)
	CreateDepartment(ctx context.Context, d store.Department) (int64, error)
	NextDepartmentSeq(ctx context.Context, id int64) (int64, error)
	CreateEmployee(ctx context.Context, e store.Employee) (int64, error)
}

// Importer stores a validated Excel file.
type Importer interface {
	Replace(ctx context.Context, kind store.Kind, name string, cells [][]any) (fileimport.Report, error)
}

// unmarshal is a seam so that a damaged data file can be tested.
var unmarshal = json.Unmarshal

type loader struct {
	st  Store
	imp Importer
	d   data
}

// Seed adds one part of the sample data. Departments and people that already exist (same key, same code) are
// left as they are; an OT or attendance file replaces the file of that kind.
func Seed(ctx context.Context, st Store, imp Importer, part string) error {
	l := &loader{st: st, imp: imp}
	if err := unmarshal(embedded, &l.d); err != nil {
		return fmt.Errorf("sample data: %w", err)
	}
	steps := map[string]func(context.Context) error{
		PartDepartments: l.departments, PartEmployees: l.employees, PartOvertime: l.overtime, PartAttendance: l.attendance,
	}
	step, ok := steps[part]
	if !ok {
		return fmt.Errorf("%w: %q", ErrUnknownPart, part)
	}
	return step(ctx)
}

// departments creates the departments that are not there yet and brings each running number up to the last one used.
func (l *loader) departments(ctx context.Context) error {
	existing, err := l.st.Departments(ctx)
	if err != nil {
		return err
	}
	for _, d := range l.d.Departments {
		if slices.ContainsFunc(existing, func(e store.Department) bool { return e.Key == d.Key || strings.EqualFold(e.Name, d.Name) }) {
			continue
		}
		id, err := l.st.CreateDepartment(ctx, store.Department{Key: d.Key, Name: d.Name, SatOff: d.SatOff, SunOff: d.SunOff, OrdinaryCap: d.OrdinaryCap})
		if err != nil {
			return err
		}
		for range d.Seq {
			if _, err := l.st.NextDepartmentSeq(ctx, id); err != nil {
				return err
			}
		}
	}
	return nil
}

// ErrNeedDepartments is returned when the people are added before their departments.
var ErrNeedDepartments = errors.New("the departments of the sample people are missing")

func (l *loader) employees(ctx context.Context) error {
	depts, err := l.st.Departments(ctx)
	if err != nil {
		return err
	}
	people, err := l.st.Employees(ctx)
	if err != nil {
		return err
	}
	for _, e := range l.d.Employees {
		if slices.ContainsFunc(people, func(p store.Employee) bool { return p.Code == e.Code }) {
			continue
		}
		i := slices.IndexFunc(depts, func(d store.Department) bool { return d.Key == l.d.Departments[e.Dept-1].Key })
		if i < 0 {
			return ErrNeedDepartments
		}
		hourly := int64(0)
		if e.Hourly != nil {
			hourly = int64(math.Round(*e.Hourly))
		}
		if _, err := l.st.CreateEmployee(ctx, store.Employee{Code: e.Code, Name: e.Name, DeptID: depts[i].ID, Salary: e.Salary, Hourly: hourly}); err != nil {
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
	report, err := l.imp.Replace(ctx, kind, name, append([][]any{header}, rows...))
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
