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

// Import checks cells (the first row is the header) and, when there is no error, replaces the stored file of
// that kind and adds the departments the file names that do not exist yet. The report is returned either way; the file is stored only when report.Errors is empty.
func (s Service) Import(ctx context.Context, kind store.Kind, name string, cells [][]any) (fileimport.Report, error) {
	dir, err := s.directory(ctx)
	if err != nil {
		return fileimport.Report{}, err
	}
	report := fileimport.Validate(kind, cells, dir)
	if len(report.Errors) > 0 {
		return report, nil
	}
	rows, err := report.StoreRows()
	if err != nil {
		return report, err
	}
	if err := s.st.ReplaceFile(ctx, kind, name, rows); err != nil {
		return report, err
	}
	report.Created, err = directory.NewDepartments(s.st).EnsureNamed(ctx, report.Units)
	return report, err
}

// Clear removes the stored file of a kind and its rows.
func (s Service) Clear(ctx context.Context, kind store.Kind) error { return s.st.DeleteFile(ctx, kind) }
