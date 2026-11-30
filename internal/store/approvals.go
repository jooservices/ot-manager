package store

import (
	"context"

	"github.com/jooservices/ot-manager/internal/store/sqlcgen"
)

// Approval says that the part of an OT registration (row RowID of the OT file) that has no attendance, described
// by Span, was approved at At.
type Approval struct {
	RowID int64  `json:"rowId"`
	Span  string `json:"span"`
	At    string `json:"at"`
}

// Approvals lists every approval.
func (s *Store) Approvals(ctx context.Context) ([]Approval, error) {
	rows, err := s.q.ListApprovals(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Approval, len(rows))
	for i, r := range rows {
		out[i] = Approval{RowID: r.RowID, Span: r.Span, At: r.At}
	}
	return out, nil
}

// PutApproval records the approval of a row, replacing an earlier one.
func (s *Store) PutApproval(ctx context.Context, a Approval) error {
	return s.q.PutApproval(ctx, sqlcgen.PutApprovalParams{RowID: a.RowID, Span: a.Span, At: a.At})
}

// DeleteApproval withdraws the approval of a row.
func (s *Store) DeleteApproval(ctx context.Context, rowID int64) error {
	return s.q.DeleteApproval(ctx, rowID)
}
