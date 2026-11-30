package store

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"hash"
	"os"
	"path/filepath"
	"strings"
)

// tables lists every table with data, parents before children.
var tables = []string{"departments", "employees", "holidays", "settings", "files", "import_batches", "import_hashes", "ot_rows", "ot_approvals", "attendance_rows", "activity_log"}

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

// Restore replaces everything with the content of a backup made by Backup, by this version or by an older one (it is
// brought up to date first). It changes nothing when the data is not a backup, or is one of a newer version.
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
	old, err := Open(ctx, path) // opening applies the migrations a backup of an older version lacks
	if err != nil {
		return errors.Join(ErrBadBackup, err)
	}
	_ = old.Close() // only the migrations were written, so closing cannot lose anything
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

// fingerprintQueries read everything a person could have changed, in a fixed order. The time a file was
// imported and the fingerprint itself are left out.
var fingerprintQueries = []string{
	"SELECT * FROM departments ORDER BY id",
	"SELECT * FROM employees ORDER BY id",
	"SELECT * FROM holidays ORDER BY day",
	"SELECT * FROM settings WHERE key <> 'seed_fingerprint' ORDER BY key",
	"SELECT kind, name FROM files ORDER BY kind",
	"SELECT * FROM ot_rows ORDER BY id",
	"SELECT * FROM attendance_rows ORDER BY id",
}

// Fingerprint is a hash of all the data, so that two states can be compared without reading both.
func (s *Store) Fingerprint(ctx context.Context) (string, error) {
	h := sha256.New()
	for _, q := range fingerprintQueries {
		if err := s.hashQuery(ctx, h, q); err != nil {
			return "", err
		}
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

func (s *Store) hashQuery(ctx context.Context, h hash.Hash, query string) error {
	rows, err := s.db.QueryContext(ctx, query)
	if err != nil {
		return err
	}
	defer func() { _ = rows.Close() }()
	cols, _ := rows.Columns() // fails only on a closed result, which this is not
	values := make([]any, len(cols))
	pointers := make([]any, len(cols))
	for i := range values {
		pointers[i] = &values[i]
	}
	for rows.Next() {
		_ = rows.Scan(pointers...)              // scanning into any never fails
		_, _ = fmt.Fprintf(h, "%v\x1f", values) // a hash never fails to write
	}
	return rows.Err()
}
