package store

import (
	"context"
	"errors"
	"time"

	"github.com/jooservices/ot-manager/internal/store/sqlcgen"
)

// Kind of an imported file.
type Kind string

// The two imported files.
const (
	KindOvertime   Kind = "ot"
	KindAttendance Kind = "bcc"
)

// ErrUnknownKind is returned for a kind other than the two above.
var ErrUnknownKind = errors.New("unknown file kind")

// File describes the file the current rows came from.
type File struct {
	Kind       Kind
	Name       string
	ImportedAt time.Time
}

// Row is one imported row: its month (YYYYMM) and its cells as a JSON array. Conflict is empty, or the cells of
// the row a later import offered in its place, as a JSON array, until the person decides.
type Row struct {
	ID       int64
	Month    int
	Data     string
	Conflict string
	BatchID  int64 // the import that added the row; 0 for rows stored before imports were recorded
}

// Batch is one import that added rows, with how many of them are still stored.
type Batch struct {
	ID   int64
	Name string
	At   string // RFC 3339, UTC
	Rows int
}

// FileInfo returns the file the rows of a kind came from, or ErrNotFound when none is loaded.
func (s *Store) FileInfo(ctx context.Context, k Kind) (File, error) {
	f, err := s.q.GetFile(ctx, string(k))
	if err != nil {
		return File{}, translate(err)
	}
	at, err := time.Parse(time.RFC3339, f.ImportedAt)
	return File{Kind: k, Name: f.Name, ImportedAt: at}, err
}

// ReplaceFile atomically replaces the rows of a kind with the rows of a new file.
func (s *Store) ReplaceFile(ctx context.Context, k Kind, name string, rows []Row) error {
	if k != KindOvertime && k != KindAttendance {
		return ErrUnknownKind
	}
	return s.tx(ctx, func(q *sqlcgen.Queries) error {
		if err := clearRows(ctx, q, k); err != nil {
			return err
		}
		if err := q.DeleteBatches(ctx, string(k)); err != nil {
			return err
		}
		if err := q.DeleteHashesOfKind(ctx, string(k)); err != nil {
			return err
		}
		batch, err := newBatch(ctx, q, k, name, len(rows))
		if err != nil {
			return err
		}
		for _, r := range rows {
			if err := insertRow(ctx, q, k, r, batch); err != nil {
				return err
			}
		}
		return q.PutFile(ctx, sqlcgen.PutFileParams{Kind: string(k), Name: name, ImportedAt: time.Now().UTC().Format(time.RFC3339)})
	})
}

// AddRows adds the rows of a file to the ones already stored and remembers the file name. The conflicts (stored
// row id to the cells the file offered instead) replace those of earlier imports: a person decides one import at a time.
func (s *Store) AddRows(ctx context.Context, k Kind, name, hash string, rows []Row, conflicts map[int64]string) error {
	if k != KindOvertime && k != KindAttendance {
		return ErrUnknownKind
	}
	return s.tx(ctx, func(q *sqlcgen.Queries) error {
		if err := clearConflicts(ctx, q, k); err != nil {
			return err
		}
		batch, err := newBatch(ctx, q, k, name, len(rows))
		if err != nil {
			return err
		}
		if err := insertRows(ctx, q, k, rows, batch); err != nil {
			return err
		}
		if err := rememberHash(ctx, q, k, name, hash, batch); err != nil {
			return err
		}
		for id, cells := range conflicts {
			if _, err := setConflict(ctx, q, k, id, cells); err != nil {
				return err
			}
		}
		return q.PutFile(ctx, sqlcgen.PutFileParams{Kind: string(k), Name: name, ImportedAt: time.Now().UTC().Format(time.RFC3339)})
	})
}

func insertRows(ctx context.Context, q *sqlcgen.Queries, k Kind, rows []Row, batch int64) error {
	for _, r := range rows {
		if err := insertRow(ctx, q, k, r, batch); err != nil {
			return err
		}
	}
	return nil
}

// rememberHash records the fingerprint of an imported file; a file without one is not recorded.
func rememberHash(ctx context.Context, q *sqlcgen.Queries, k Kind, name, hash string, batch int64) error {
	if hash == "" {
		return nil
	}
	return q.InsertHash(ctx, sqlcgen.InsertHashParams{Kind: string(k), Hash: hash, Name: name, At: time.Now().UTC().Format(time.RFC3339), BatchID: batch})
}

// Row returns one stored row.
func (s *Store) Row(ctx context.Context, k Kind, id int64) (Row, error) {
	switch k {
	case KindOvertime:
		r, err := s.q.GetOtRow(ctx, id)
		return Row{ID: r.ID, Month: int(r.Month), Data: r.Data, Conflict: r.Conflict, BatchID: r.BatchID}, translate(err)
	case KindAttendance:
		r, err := s.q.GetAttendanceRow(ctx, id)
		return Row{ID: r.ID, Month: int(r.Month), Data: r.Data, Conflict: r.Conflict, BatchID: r.BatchID}, translate(err)
	default:
		return Row{}, ErrUnknownKind
	}
}

// UpdateRow replaces the month and the cells of a stored row and settles its conflict.
func (s *Store) UpdateRow(ctx context.Context, k Kind, r Row) error {
	switch k {
	case KindOvertime:
		return affected(s.q.UpdateOtRow(ctx, sqlcgen.UpdateOtRowParams{Month: int64(r.Month), Data: r.Data, ID: r.ID}))
	case KindAttendance:
		return affected(s.q.UpdateAttendanceRow(ctx, sqlcgen.UpdateAttendanceRowParams{Month: int64(r.Month), Data: r.Data, ID: r.ID}))
	default:
		return ErrUnknownKind
	}
}

// ClearConflict keeps the stored row as it is and settles its conflict.
func (s *Store) ClearConflict(ctx context.Context, k Kind, id int64) error {
	if k != KindOvertime && k != KindAttendance {
		return ErrUnknownKind
	}
	return affected(setConflict(ctx, s.q, k, id, ""))
}

func setConflict(ctx context.Context, q *sqlcgen.Queries, k Kind, id int64, cells string) (int64, error) {
	if k == KindOvertime {
		return q.SetOtConflict(ctx, sqlcgen.SetOtConflictParams{Conflict: cells, ID: id})
	}
	return q.SetAttendanceConflict(ctx, sqlcgen.SetAttendanceConflictParams{Conflict: cells, ID: id})
}

func clearConflicts(ctx context.Context, q *sqlcgen.Queries, k Kind) error {
	if k == KindOvertime {
		return q.ClearOtConflicts(ctx)
	}
	return q.ClearAttendanceConflicts(ctx)
}

// DeleteFile removes the rows of a kind and forgets the file.
func (s *Store) DeleteFile(ctx context.Context, k Kind) error {
	if k != KindOvertime && k != KindAttendance {
		return ErrUnknownKind
	}
	return s.tx(ctx, func(q *sqlcgen.Queries) error {
		if err := clearRows(ctx, q, k); err != nil {
			return err
		}
		return forget(ctx, q, k)
	})
}

// forget removes the file of a kind and its batches.
func forget(ctx context.Context, q *sqlcgen.Queries, k Kind) error {
	if err := q.DeleteBatches(ctx, string(k)); err != nil {
		return err
	}
	if err := q.DeleteHashesOfKind(ctx, string(k)); err != nil {
		return err
	}
	return q.DeleteFile(ctx, string(k))
}

// Batches lists the imports of a kind that still have rows, oldest first.
func (s *Store) Batches(ctx context.Context, k Kind) ([]Batch, error) {
	switch k {
	case KindOvertime:
		rows, err := s.q.ListOtBatches(ctx)
		out := make([]Batch, len(rows))
		for i, r := range rows {
			out[i] = Batch{ID: r.ID, Name: r.Name, At: r.At, Rows: int(r.RowCount)}
		}
		return out, err
	case KindAttendance:
		rows, err := s.q.ListAttendanceBatches(ctx)
		out := make([]Batch, len(rows))
		for i, r := range rows {
			out[i] = Batch{ID: r.ID, Name: r.Name, At: r.At, Rows: int(r.RowCount)}
		}
		return out, err
	default:
		return nil, ErrUnknownKind
	}
}

// DeleteRows removes the rows with the given ids and returns how many there were. When none is left the file is forgotten.
func (s *Store) DeleteRows(ctx context.Context, k Kind, ids []int64) (int, error) {
	return s.removeRows(ctx, k, func(q *sqlcgen.Queries) (int64, error) {
		var n int64
		for _, id := range ids {
			one, err := deleteRowByID(ctx, q, k, id)
			if err != nil {
				return n, err
			}
			n += one
		}
		return n, nil
	})
}

// DeleteBatch removes the rows an import added and returns how many there were. When none is left the file is forgotten.
func (s *Store) DeleteBatch(ctx context.Context, k Kind, id int64) (int, error) {
	return s.removeRows(ctx, k, func(q *sqlcgen.Queries) (int64, error) {
		n, err := deleteRowsOfBatch(ctx, q, k, id)
		if err != nil {
			return n, err
		}
		if err := q.DeleteHashesOfBatch(ctx, id); err != nil {
			return n, err
		}
		return n, q.DeleteBatchRecord(ctx, id)
	})
}

// removeRows runs a removal in a transaction and forgets the file of the kind when no row is left.
func (s *Store) removeRows(ctx context.Context, k Kind, remove func(*sqlcgen.Queries) (int64, error)) (int, error) {
	if k != KindOvertime && k != KindAttendance {
		return 0, ErrUnknownKind
	}
	var removed int64
	err := s.tx(ctx, func(q *sqlcgen.Queries) (err error) {
		if removed, err = remove(q); err != nil {
			return err
		}
		return forgetIfEmpty(ctx, q, k)
	})
	return int(removed), err
}

func deleteRowByID(ctx context.Context, q *sqlcgen.Queries, k Kind, id int64) (int64, error) {
	if k == KindOvertime {
		return q.DeleteOtRowByID(ctx, id)
	}
	return q.DeleteAttendanceRowByID(ctx, id)
}

func deleteRowsOfBatch(ctx context.Context, q *sqlcgen.Queries, k Kind, id int64) (int64, error) {
	if k == KindOvertime {
		return q.DeleteOtRowsOfBatch(ctx, id)
	}
	return q.DeleteAttendanceRowsOfBatch(ctx, id)
}

// forgetIfEmpty forgets the file of a kind and its batches when no row of the kind is left.
func forgetIfEmpty(ctx context.Context, q *sqlcgen.Queries, k Kind) error {
	if k == KindOvertime {
		if err := q.ForgetOtBatchesIfEmpty(ctx); err != nil {
			return err
		}
		if err := q.ForgetOtHashesIfEmpty(ctx); err != nil {
			return err
		}
		return q.ForgetOtFileIfEmpty(ctx)
	}
	if err := q.ForgetAttendanceBatchesIfEmpty(ctx); err != nil {
		return err
	}
	if err := q.ForgetAttendanceHashesIfEmpty(ctx); err != nil {
		return err
	}
	return q.ForgetAttendanceFileIfEmpty(ctx)
}

func clearRows(ctx context.Context, q *sqlcgen.Queries, k Kind) error {
	if k == KindOvertime {
		return q.DeleteOtRows(ctx)
	}
	return q.DeleteAttendanceRows(ctx)
}

func insertRow(ctx context.Context, q *sqlcgen.Queries, k Kind, r Row, batch int64) error {
	if k == KindOvertime {
		return q.InsertOtRow(ctx, sqlcgen.InsertOtRowParams{Month: int64(r.Month), Data: r.Data, BatchID: batch})
	}
	return q.InsertAttendanceRow(ctx, sqlcgen.InsertAttendanceRowParams{Month: int64(r.Month), Data: r.Data, BatchID: batch})
}

// newBatch records an import and returns its id; an import that adds nothing has no batch (0).
func newBatch(ctx context.Context, q *sqlcgen.Queries, k Kind, name string, rows int) (int64, error) {
	if rows == 0 {
		return 0, nil
	}
	return q.InsertBatch(ctx, sqlcgen.InsertBatchParams{Kind: string(k), Name: name, At: time.Now().UTC().Format(time.RFC3339)})
}

// Rows returns the rows of a kind in import order; month 0 means every month.
func (s *Store) Rows(ctx context.Context, k Kind, month int) ([]Row, error) {
	switch {
	case k == KindOvertime && month == 0:
		return mapRows(s.q.ListOtRows(ctx))
	case k == KindOvertime:
		return mapRows(s.q.ListOtRowsByMonth(ctx, int64(month)))
	case k == KindAttendance && month == 0:
		return mapAttendance(s.q.ListAttendanceRows(ctx))
	case k == KindAttendance:
		return mapAttendance(s.q.ListAttendanceRowsByMonth(ctx, int64(month)))
	default:
		return nil, ErrUnknownKind
	}
}

func mapRows(rows []sqlcgen.OtRow, err error) ([]Row, error) {
	out := make([]Row, len(rows))
	for i, r := range rows {
		out[i] = Row{ID: r.ID, Month: int(r.Month), Data: r.Data, Conflict: r.Conflict, BatchID: r.BatchID}
	}
	return out, err
}

func mapAttendance(rows []sqlcgen.AttendanceRow, err error) ([]Row, error) {
	out := make([]Row, len(rows))
	for i, r := range rows {
		out[i] = Row{ID: r.ID, Month: int(r.Month), Data: r.Data, Conflict: r.Conflict, BatchID: r.BatchID}
	}
	return out, err
}

// Months lists the months (YYYYMM) that have rows in either file, oldest first.
func (s *Store) Months(ctx context.Context) ([]int, error) {
	ms, err := s.q.ListMonths(ctx)
	out := make([]int, len(ms))
	for i, m := range ms {
		out[i] = int(m)
	}
	return out, err
}

// RowCount returns how many rows a kind has.
func (s *Store) RowCount(ctx context.Context, k Kind) (int, error) {
	switch k {
	case KindOvertime:
		n, err := s.q.CountOtRows(ctx)
		return int(n), err
	case KindAttendance:
		n, err := s.q.CountAttendanceRows(ctx)
		return int(n), err
	}
	return 0, ErrUnknownKind
}

// ImportedFile is a file that was imported before.
type ImportedFile struct {
	Name string
	At   string // RFC 3339, UTC
}

// SeenFile says whether a file with this fingerprint was imported (and not removed since): ErrNotFound when not.
func (s *Store) SeenFile(ctx context.Context, k Kind, hash string) (ImportedFile, error) {
	f, err := s.q.GetHash(ctx, sqlcgen.GetHashParams{Kind: string(k), Hash: hash})
	return ImportedFile{Name: f.Name, At: f.At}, translate(err)
}

// MonthsOf lists the months (YYYYMM) that have rows in the file of one kind, oldest first.
func (s *Store) MonthsOf(ctx context.Context, k Kind) ([]int, error) {
	var months []int64
	var err error
	switch k {
	case KindOvertime:
		months, err = s.q.ListOtMonths(ctx)
	case KindAttendance:
		months, err = s.q.ListAttendanceMonths(ctx)
	default:
		return nil, ErrUnknownKind
	}
	out := make([]int, len(months))
	for i, m := range months {
		out[i] = int(m)
	}
	return out, err
}
