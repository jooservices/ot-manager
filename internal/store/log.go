package store

import (
	"context"
	"time"

	"github.com/jooservices/ot-manager/internal/store/sqlcgen"
)

// LogEntry is one line of the activity log: what was done, to what, and what it changed. Detail holds the data
// before and after as JSON, or is empty.
type LogEntry struct {
	ID      int64  `json:"id"`
	At      string `json:"at"` // RFC 3339, UTC
	Action  string `json:"action"`
	Entity  string `json:"entity"`
	Subject string `json:"subject"`
	Summary string `json:"summary"`
	Detail  string `json:"detail"`
}

// now is time.Now; tests replace it to fix the time of an entry.
var now = time.Now

// Log appends an entry to the activity log, stamped with the current time.
func (s *Store) Log(ctx context.Context, e LogEntry) error {
	return s.q.InsertLog(ctx, sqlcgen.InsertLogParams{
		At: now().UTC().Format(time.RFC3339), Action: e.Action, Entity: e.Entity, Subject: e.Subject, Summary: e.Summary, Detail: e.Detail,
	})
}

// LogEntries returns the latest entries, newest first.
func (s *Store) LogEntries(ctx context.Context, limit int64) ([]LogEntry, error) {
	rows, err := s.q.ListLog(ctx, limit)
	out := make([]LogEntry, len(rows))
	for i, r := range rows {
		out[i] = LogEntry(r)
	}
	return out, err
}
