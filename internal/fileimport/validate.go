package fileimport

import (
	"encoding/json"
	"fmt"

	"github.com/jooservices/ot-manager/internal/store"
)

// Directory is what the file is checked against: the people already known, by folded name and by code
// (including their former codes).
type Directory struct {
	Names map[string]bool
	Codes map[string]bool
}

// Row is one valid data row and the month it belongs to (year*100+month, 0 when the date is not valid).
type Row struct {
	Month int
	Cells []any
}

// Report is the outcome of checking a file. A file can be imported only when Errors is empty.
type Report struct {
	Errors   []string
	Warnings []string
	Rows     []Row
	Groups   []string
	// Units are the distinct departments named by the rows of an OT list, in file order.
	Units []string
	// Created are the departments the import added because they did not exist yet.
	Created []string
	// Added, Existing and Conflicts say what an import did with the rows: new rows stored, rows already stored
	// exactly so, and stored rows that differ from the file and were marked instead of changed.
	Added, Existing, Conflicts int
	// Blank counts the rows of the file that hold no record: empty rows and the headings of the groups in attendance.
	Blank int
	// SameAs and SameAt name the earlier import when the whole file is one that was imported before: nothing is read.
	SameAs, SameAt string
}

// problems collects the errors and warnings found while reading.
type problems struct {
	errors, warnings []string
}

func (p *problems) errorf(format string, args ...any) {
	p.errors = append(p.errors, fmt.Sprintf(format, args...))
}
func (p *problems) warnf(format string, args ...any) {
	p.warnings = append(p.warnings, fmt.Sprintf(format, args...))
}

// Validate checks the cells of a file: the first row is the header, the others are data.
func Validate(kind store.Kind, cells [][]any, dir Directory) Report {
	if len(cells) == 0 {
		cells = [][]any{nil}
	}
	where, missing, extra := layoutOf(Required(kind), Optional(kind), cells[0])
	if errs := headerErrors(missing); len(errs) > 0 {
		return Report{Errors: errs}
	}
	rows := make([][]any, 0, len(cells)-1)
	for _, raw := range cells[1:] {
		rows = append(rows, rowOf(kind, where, raw))
	}
	var report Report
	if kind == store.KindOvertime {
		report = scanOvertime(rows, dir)
	} else {
		report = scanAttendance(rows, dir)
	}
	report.Warnings = append(ignoredWarning(extra), report.Warnings...)
	return report
}

// rowOf puts a row of the file in the order the application keeps it. A department heading of the attendance
// report (only its first cell filled) stays as it is.
func rowOf(kind store.Kind, where layout, raw []any) []any {
	if _, heading := groupTitle(raw); heading && kind == store.KindAttendance {
		return raw
	}
	return where.remap(raw)
}

// marshal is a seam so that the failure of encoding can be tested.
var marshal = json.Marshal

// StoreRows encodes the rows of a report the way the store keeps them.
func (r Report) StoreRows() ([]store.Row, error) {
	out := make([]store.Row, len(r.Rows))
	for i, row := range r.Rows {
		data, err := marshal(row.Cells)
		if err != nil {
			return nil, fmt.Errorf("encode row %d: %w", i+1, err)
		}
		out[i] = store.Row{Month: row.Month, Data: string(data)}
	}
	return out, nil
}

// Cells are the cells of the valid rows, in file order.
func (r Report) Cells() [][]any {
	out := make([][]any, len(r.Rows))
	for i, row := range r.Rows {
		out[i] = row.Cells
	}
	return out
}

// MonthOf is the month (YYYYMM) of the row whose cells are given as a JSON array, 0 when its date is not valid.
func MonthOf(kind store.Kind, data string) (int, error) {
	var cells []any
	if err := json.Unmarshal([]byte(data), &cells); err != nil {
		return 0, fmt.Errorf("decode row: %w", err)
	}
	return MonthOfCells(kind, cells), nil
}

// MonthOfCells is the month (YYYYMM) of a row, 0 when its date is not valid.
func MonthOfCells(kind store.Kind, cells []any) int {
	if kind == store.KindOvertime {
		return dayMonth(cell(cells, OTDate))
	}
	return dayMonth(cell(cells, AttDate))
}
