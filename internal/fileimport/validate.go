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
		return Report{Errors: headerErrors(Columns(kind), nil)}
	}
	if errs := headerErrors(Columns(kind), cells[0]); len(errs) > 0 {
		return Report{Errors: errs}
	}
	if kind == store.KindOvertime {
		return scanOvertime(cells[1:], dir)
	}
	return scanAttendance(cells[1:], dir)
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
