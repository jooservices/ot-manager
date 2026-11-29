//go:build !windows

package backup

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jooservices/ot-manager/internal/testkit"
)

// Windows lists a file as an empty folder and ignores the read-only mode of a folder, so these only run elsewhere.
func TestKeepAndListReportWhatTheFileSystemRefuses(t *testing.T) {
	file := filepath.Join(t.TempDir(), "file")
	testkit.NoError(t, os.WriteFile(file, []byte("x"), 0o600))
	_, err := List(file)
	testkit.Fails(t, "not a folder", err)
	dir := t.TempDir()
	testkit.NoError(t, os.WriteFile(filepath.Join(dir, "ot-manager-20260101-000000.db"), []byte("x"), 0o600))
	testkit.NoError(t, os.Chmod(dir, 0o500))
	_, err = Keep(ctx, dir, snap("x"), time.Date(2026, 1, 2, 0, 0, 0, 0, time.Local), 1)
	testkit.Fails(t, "cannot write or remove", err)
	testkit.NoError(t, os.Chmod(dir, 0o700))
}
