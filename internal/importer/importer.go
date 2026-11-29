// Package importer validates an Excel file against the people already known and stores its rows. A file with
// any error is refused as a whole; warnings are reported and never block.
package importer

import (
	"context"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/textfold"
)

// Store is the part of the repository the import needs.
type Store interface {
	directory.DepartmentStore
	ReplaceFile(ctx context.Context, kind store.Kind, name string, rows []store.Row) error
	AddRows(ctx context.Context, kind store.Kind, name string, rows []store.Row, conflicts map[int64]string) error
	Rows(ctx context.Context, kind store.Kind, month int) ([]store.Row, error)
	Row(ctx context.Context, kind store.Kind, id int64) (store.Row, error)
	UpdateRow(ctx context.Context, kind store.Kind, row store.Row) error
	ClearConflict(ctx context.Context, kind store.Kind, id int64) error
	DeleteFile(ctx context.Context, kind store.Kind) error
}

// Service imports files.
type Service struct{ st Store }

// New returns a Service over st.
func New(st Store) Service { return Service{st: st} }

// directory lists the names and codes (including former codes) the file is checked against.
func (s Service) directory(ctx context.Context) (fileimport.Directory, error) {
	emps, err := s.st.Employees(ctx)
	d := fileimport.Directory{Names: map[string]bool{}, Codes: map[string]bool{}}
	for _, e := range emps {
		d.Names[textfold.Fold(e.Name)] = true
		d.Codes[e.Code] = true
		for _, old := range e.OldCodes {
			d.Codes[old] = true
		}
	}
	return d, err
}

// check validates the cells of a file (the first row is the header) and encodes its rows for the store. The report
// has errors when the file cannot be imported; the encoded rows are then nil.
func (s Service) check(ctx context.Context, kind store.Kind, cells [][]any) (fileimport.Report, []store.Row, error) {
	dir, err := s.directory(ctx)
	if err != nil {
		return fileimport.Report{}, nil, err
	}
	report := fileimport.Validate(kind, cells, dir)
	if len(report.Errors) > 0 {
		return report, nil, nil
	}
	rows, err := report.StoreRows()
	return report, rows, err
}

// finish adds the departments the file names that do not exist yet.
func (s Service) finish(ctx context.Context, report fileimport.Report) (fileimport.Report, error) {
	var err error
	report.Created, err = directory.NewDepartments(s.st).EnsureNamed(ctx, report.Units)
	return report, err
}

// Import adds the rows of a file to the stored ones. A row whose key is already stored is not imported: when its
// content differs, the stored row is marked with what the file offered so that the person can decide. Departments
// the file names that do not exist yet are created. The report is returned either way; nothing is stored when it has errors.
func (s Service) Import(ctx context.Context, kind store.Kind, name string, cells [][]any) (fileimport.Report, error) {
	report, rows, err := s.check(ctx, kind, cells)
	if err != nil || len(report.Errors) > 0 {
		return report, err
	}
	stored, err := s.st.Rows(ctx, kind, 0)
	if err != nil {
		return report, err
	}
	merged, err := fileimport.Merge(kind, stored, report.Cells(), rows)
	if err != nil {
		return report, err
	}
	if err := s.st.AddRows(ctx, kind, name, merged.Add, merged.Conflicts); err != nil {
		return report, err
	}
	report.Added, report.Existing, report.Conflicts = len(merged.Add), merged.Same, len(merged.Conflicts)
	return s.finish(ctx, report)
}

// Replace stores a file in place of everything stored of its kind. It is how the sample data is loaded.
func (s Service) Replace(ctx context.Context, kind store.Kind, name string, cells [][]any) (fileimport.Report, error) {
	report, rows, err := s.check(ctx, kind, cells)
	if err != nil || len(report.Errors) > 0 {
		return report, err
	}
	if err := s.st.ReplaceFile(ctx, kind, name, rows); err != nil {
		return report, err
	}
	report.Added = len(rows)
	return s.finish(ctx, report)
}

// Resolve settles the conflict of a stored row: the row stays as it is, or takes the content the file offered.
func (s Service) Resolve(ctx context.Context, kind store.Kind, id int64, useFile bool) error {
	row, err := s.st.Row(ctx, kind, id)
	if err != nil {
		return err
	}
	if row.Conflict == "" {
		return directory.ValidationError("Dòng này không có gì để quyết định.")
	}
	if !useFile {
		return s.st.ClearConflict(ctx, kind, id)
	}
	month, err := fileimport.MonthOf(kind, row.Conflict)
	if err != nil {
		return err
	}
	return s.st.UpdateRow(ctx, kind, store.Row{ID: id, Month: month, Data: row.Conflict})
}

// Clear removes the stored file of a kind and its rows.
func (s Service) Clear(ctx context.Context, kind store.Kind) error { return s.st.DeleteFile(ctx, kind) }
