// Package importer validates an Excel file against the people already known and stores its rows. A file with
// any error is refused as a whole; warnings are reported and never block.
package importer

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/textfold"
)

// Store is the part of the repository the import needs.
type Store interface {
	directory.DepartmentStore
	ReplaceFile(ctx context.Context, kind store.Kind, name string, rows []store.Row) error
	AddRows(ctx context.Context, kind store.Kind, name, hash string, rows []store.Row, conflicts map[int64]string) error
	SeenFile(ctx context.Context, kind store.Kind, hash string) (store.ImportedFile, error)
	Rows(ctx context.Context, kind store.Kind, month int) ([]store.Row, error)
	Row(ctx context.Context, kind store.Kind, id int64) (store.Row, error)
	UpdateRow(ctx context.Context, kind store.Kind, row store.Row) error
	ClearConflict(ctx context.Context, kind store.Kind, id int64) error
	Batches(ctx context.Context, kind store.Kind) ([]store.Batch, error)
	DeleteRows(ctx context.Context, kind store.Kind, ids []int64) (int, error)
	DeleteBatch(ctx context.Context, kind store.Kind, id int64) (int, error)
	FileInfo(ctx context.Context, kind store.Kind) (store.File, error)
	DeleteFile(ctx context.Context, kind store.Kind) error
}

// Service imports files.
type Service struct {
	st   Store
	last *removed // what the latest removal took out, so that one step can be undone
}

// removed is the rows a removal took out and the name of the file they came from.
type removed struct {
	kind store.Kind
	name string
	rows []store.Row
}

// New returns a Service over st.
func New(st Store) Service { return Service{st: st, last: &removed{}} }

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
func (s Service) Import(ctx context.Context, kind store.Kind, name, hash string, cells [][]any) (fileimport.Report, error) {
	if hash != "" {
		seen, err := s.st.SeenFile(ctx, kind, hash)
		if err == nil {
			return fileimport.Report{SameAs: seen.Name, SameAt: seen.At}, nil
		}
		if !errors.Is(err, store.ErrNotFound) {
			return fileimport.Report{}, err
		}
	}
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
	if err := s.st.AddRows(ctx, kind, name, hash, merged.Add, merged.Conflicts); err != nil {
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

// EditRow replaces the cells of the file's columns of a stored row, after checking them like a row of a file; the
// cells after the file's columns (the department an attendance row sat under) stay as they are.
func (s Service) EditRow(ctx context.Context, kind store.Kind, id int64, cells []any) error {
	row, err := s.st.Row(ctx, kind, id)
	if err != nil {
		return err
	}
	var stored []any
	if err := json.Unmarshal([]byte(row.Data), &stored); err != nil {
		return fmt.Errorf("decode stored row %d: %w", id, err)
	}
	header := fileimport.Columns(kind)
	if len(cells) != len(header) {
		return directory.ValidationError(fmt.Sprintf("Dòng phải có đủ %d cột.", len(header)))
	}
	cols := make([]any, len(header))
	for i, h := range header {
		cols[i] = h
	}
	dir, err := s.directory(ctx)
	if err != nil {
		return err
	}
	if report := fileimport.Validate(kind, [][]any{cols, cells}, dir); len(report.Errors) > 0 {
		return directory.ValidationError(strings.TrimPrefix(report.Errors[0], "Dòng 2: "))
	}
	merged := append(append([]any{}, cells...), stored[min(len(header), len(stored)):]...)
	data, _ := json.Marshal(merged) // cells that came from JSON and passed the checks encode again
	return s.st.UpdateRow(ctx, kind, store.Row{ID: id, Month: fileimport.MonthOfCells(kind, merged), Data: string(data)})
}

// DeleteRows removes the rows the person selected and returns how many were removed.
func (s Service) DeleteRows(ctx context.Context, kind store.Kind, ids []int64) (int, error) {
	if len(ids) == 0 {
		return 0, directory.ValidationError("Chưa chọn dòng nào để xóa.")
	}
	chosen := make(map[int64]bool, len(ids))
	for _, id := range ids {
		chosen[id] = true
	}
	if err := s.remember(ctx, kind, "", func(r store.Row) bool { return chosen[r.ID] }); err != nil {
		return 0, err
	}
	return s.st.DeleteRows(ctx, kind, ids)
}

// remember keeps the rows a removal is about to take out.
func (s Service) remember(ctx context.Context, kind store.Kind, name string, taken func(store.Row) bool) error {
	rows, err := s.st.Rows(ctx, kind, 0)
	if err != nil {
		return err
	}
	if name == "" {
		if f, err := s.st.FileInfo(ctx, kind); err == nil {
			name = f.Name
		}
	}
	*s.last = removed{kind: kind, name: name}
	for _, r := range rows {
		if taken(r) {
			s.last.rows = append(s.last.rows, r)
		}
	}
	return nil
}

// Undelete puts back what the latest removal took out, as a new import, and returns how many rows came back.
func (s Service) Undelete(ctx context.Context, kind store.Kind) (int, error) {
	if s.last.kind != kind || len(s.last.rows) == 0 {
		return 0, directory.ValidationError("Không có gì để hoàn tác.")
	}
	rows := make([]store.Row, len(s.last.rows))
	for i, r := range s.last.rows {
		rows[i] = store.Row{Month: r.Month, Data: r.Data}
	}
	name := "Khôi phục: " + s.last.name
	if err := s.st.AddRows(ctx, kind, name, "", rows, nil); err != nil {
		return 0, err
	}
	*s.last = removed{}
	return len(rows), nil
}

// UndoLast removes the rows the latest import added and returns how many were removed.
func (s Service) UndoLast(ctx context.Context, kind store.Kind) (int, error) {
	batches, err := s.st.Batches(ctx, kind)
	if err != nil {
		return 0, err
	}
	if len(batches) == 0 {
		return 0, directory.ValidationError("Không có lần nhập nào để xóa.")
	}
	return s.DeleteBatch(ctx, kind, batches[len(batches)-1].ID)
}

// DeleteBatch removes the rows one import added and returns how many were removed.
func (s Service) DeleteBatch(ctx context.Context, kind store.Kind, id int64) (int, error) {
	batches, err := s.st.Batches(ctx, kind)
	if err != nil {
		return 0, err
	}
	name := ""
	for _, b := range batches {
		if b.ID == id {
			name = b.Name
		}
	}
	if err := s.remember(ctx, kind, name, func(r store.Row) bool { return r.BatchID == id }); err != nil {
		return 0, err
	}
	return s.st.DeleteBatch(ctx, kind, id)
}

// Clear removes the stored file of a kind and its rows.
func (s Service) Clear(ctx context.Context, kind store.Kind) error { return s.st.DeleteFile(ctx, kind) }
