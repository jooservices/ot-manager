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
		for _, r := range rows {
			if err := insertRow(ctx, q, k, r); err != nil {
				return err
			}
		}
		return q.PutFile(ctx, sqlcgen.PutFileParams{Kind: string(k), Name: name, ImportedAt: time.Now().UTC().Format(time.RFC3339)})
	})
}

// AddRows adds the rows of a file to the ones already stored and remembers the file name. The conflicts (stored
// row id to the cells the file offered instead) replace those of earlier imports: a person decides one import at a time.
func (s *Store) AddRows(ctx context.Context, k Kind, name string, rows []Row, conflicts map[int64]string) error {
	if k != KindOvertime && k != KindAttendance {
		return ErrUnknownKind
	}
	return s.tx(ctx, func(q *sqlcgen.Queries) error {
		if err := clearConflicts(ctx, q, k); err != nil {
			return err
		}
		for _, r := range rows {
			if err := insertRow(ctx, q, k, r); err != nil {
				return err
			}
		}
		for id, cells := range conflicts {
			if _, err := setConflict(ctx, q, k, id, cells); err != nil {
				return err
			}
		}
		return q.PutFile(ctx, sqlcgen.PutFileParams{Kind: string(k), Name: name, ImportedAt: time.Now().UTC().Format(time.RFC3339)})
	})
}

// Row returns one stored row.
func (s *Store) Row(ctx context.Context, k Kind, id int64) (Row, error) {
	switch k {
	case KindOvertime:
		r, err := s.q.GetOtRow(ctx, id)
		return Row{ID: r.ID, Month: int(r.Month), Data: r.Data, Conflict: r.Conflict}, translate(err)
	case KindAttendance:
		r, err := s.q.GetAttendanceRow(ctx, id)
		return Row{ID: r.ID, Month: int(r.Month), Data: r.Data, Conflict: r.Conflict}, translate(err)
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
		return q.DeleteFile(ctx, string(k))
	})
}

func clearRows(ctx context.Context, q *sqlcgen.Queries, k Kind) error {
	if k == KindOvertime {
		return q.DeleteOtRows(ctx)
	}
	return q.DeleteAttendanceRows(ctx)
}

func insertRow(ctx context.Context, q *sqlcgen.Queries, k Kind, r Row) error {
	if k == KindOvertime {
		return q.InsertOtRow(ctx, sqlcgen.InsertOtRowParams{Month: int64(r.Month), Data: r.Data})
	}
	return q.InsertAttendanceRow(ctx, sqlcgen.InsertAttendanceRowParams{Month: int64(r.Month), Data: r.Data})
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
		out[i] = Row{ID: r.ID, Month: int(r.Month), Data: r.Data, Conflict: r.Conflict}
	}
	return out, err
}

func mapAttendance(rows []sqlcgen.AttendanceRow, err error) ([]Row, error) {
	out := make([]Row, len(rows))
	for i, r := range rows {
		out[i] = Row{ID: r.ID, Month: int(r.Month), Data: r.Data, Conflict: r.Conflict}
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
