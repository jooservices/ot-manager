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

// Row is one imported row: its month (YYYYMM) and its cells as a JSON array.
type Row struct {
	Month int
	Data  string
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
		out[i] = Row{Month: int(r.Month), Data: r.Data}
	}
	return out, err
}

func mapAttendance(rows []sqlcgen.AttendanceRow, err error) ([]Row, error) {
	out := make([]Row, len(rows))
	for i, r := range rows {
		out[i] = Row{Month: int(r.Month), Data: r.Data}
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
