package store

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

// tables lists every table with data, parents before children.
var tables = []string{"departments", "employees", "holidays", "settings", "files", "ot_rows", "attendance_rows"}

// ErrBadBackup is returned when a file offered for restore is not a backup of this version.
var ErrBadBackup = errors.New("not a backup of this version")

// makeTemp is os.MkdirTemp; tests replace it to simulate a full disk.
var makeTemp = os.MkdirTemp

// Backup returns a consistent copy of the whole database as a SQLite file.
func (s *Store) Backup(ctx context.Context) ([]byte, error) {
	dir, err := makeTemp("", "ot-manager-backup-")
	if err != nil {
		return nil, err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	path := filepath.Join(dir, "backup.db")
	if _, err := s.db.ExecContext(ctx, "VACUUM INTO ?", path); err != nil {
		return nil, err
	}
	return os.ReadFile(path)
}

// Restore replaces everything with the content of a backup made by Backup. It changes nothing when the data is
// not a backup of the same schema version.
func (s *Store) Restore(ctx context.Context, data []byte) (err error) {
	dir, err := makeTemp("", "ot-manager-restore-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	path := filepath.Join(dir, "restore.db")
	if err := os.WriteFile(path, data, 0o600); err != nil {
		return err
	}
	if _, err := s.db.ExecContext(ctx, "ATTACH DATABASE ? AS backup", path); err != nil {
		return errors.Join(ErrBadBackup, err)
	}
	defer func() {
		_, detachErr := s.db.ExecContext(ctx, "DETACH DATABASE backup")
		err = errors.Join(err, detachErr)
	}()
	return s.copyFromBackup(ctx)
}

// copyFromBackup checks the attached backup and copies its tables over the current ones in one transaction.
func (s *Store) copyFromBackup(ctx context.Context) error {
	var theirs, ours int
	// When a read fails its number stays 0, which differs from any real schema version.
	_ = s.db.QueryRowContext(ctx, "PRAGMA backup.user_version").Scan(&theirs)
	_ = s.db.QueryRowContext(ctx, "PRAGMA main.user_version").Scan(&ours)
	if theirs != ours {
		return ErrBadBackup
	}
	var script strings.Builder
	for i := len(tables) - 1; i >= 0; i-- {
		fmt.Fprintf(&script, "DELETE FROM main.%s;\n", tables[i])
	}
	for _, t := range tables {
		fmt.Fprintf(&script, "INSERT INTO main.%s SELECT * FROM backup.%s;\n", t, t)
	}
	return s.inTx(ctx, func(t *sql.Tx) error {
		_, err := t.ExecContext(ctx, script.String())
		return err
	})
}
