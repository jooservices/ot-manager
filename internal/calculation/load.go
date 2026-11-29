package calculation

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/store"
)

// Source is the part of the repository the calculation reads.
type Source interface {
	Departments(ctx context.Context) ([]store.Department, error)
	Employees(ctx context.Context) ([]store.Employee, error)
	Holidays(ctx context.Context) ([]store.Holiday, error)
	Rows(ctx context.Context, kind store.Kind, month int) ([]store.Row, error)
}

// Rules gives the settings in force.
type Rules interface {
	Get(ctx context.Context) (rules.Settings, error)
}

// dataRow is one stored Excel row with its cells decoded.
type dataRow struct {
	Month int
	Cells []any
}

// dataset is everything read from the repository for one calculation.
type dataset struct {
	depts    []store.Department
	emps     []store.Employee
	holidays []store.Holiday
	ot       []dataRow
	att      []dataRow
	rules    rules.Settings
}

func decode(rows []store.Row) ([]dataRow, error) {
	out := make([]dataRow, len(rows))
	for i, r := range rows {
		out[i].Month = r.Month
		if err := json.Unmarshal([]byte(r.Data), &out[i].Cells); err != nil {
			return nil, fmt.Errorf("decode stored row %d: %w", i+1, err)
		}
	}
	return out, nil
}

// load reads the directory, the holidays, the rules and both files.
func load(ctx context.Context, src Source, rs Rules) (d dataset, err error) {
	if d.depts, err = src.Departments(ctx); err != nil {
		return d, err
	}
	if d.emps, err = src.Employees(ctx); err != nil {
		return d, err
	}
	if d.holidays, err = src.Holidays(ctx); err != nil {
		return d, err
	}
	if d.rules, err = rs.Get(ctx); err != nil {
		return d, err
	}
	if d.ot, err = loadRows(ctx, src, store.KindOvertime); err != nil {
		return d, err
	}
	d.att, err = loadRows(ctx, src, store.KindAttendance)
	return d, err
}

func loadRows(ctx context.Context, src Source, kind store.Kind) ([]dataRow, error) {
	rows, err := src.Rows(ctx, kind, 0)
	if err != nil {
		return nil, err
	}
	return decode(rows)
}
