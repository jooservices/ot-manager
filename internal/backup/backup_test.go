package backup

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

func snap(text string) func(context.Context) ([]byte, error) {
	return func(context.Context) ([]byte, error) { return []byte(text), nil }
}

func TestKeepWritesASnapshotAndForgetsTheOldestBeyondTheLimit(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "backups")
	day := time.Date(2026, 11, 30, 9, 0, 0, 0, time.Local)
	for i := range 4 {
		name := testkit.Must(Keep(ctx, dir, snap("data"), day.Add(time.Duration(i)*time.Hour), 3)).At(t)
		testkit.Eq(t, "name", name, "ot-manager-20261130-"+day.Add(time.Duration(i)*time.Hour).Format("150405")+".db")
	}
	all := testkit.Must(List(dir)).At(t)
	testkit.Eq(t, "three are kept, newest first", [3]any{len(all), all[0].Name, all[2].Size}, [3]any{3, "ot-manager-20261130-120000.db", int64(4)})
	testkit.NoError(t, os.WriteFile(filepath.Join(dir, "notes.txt"), []byte("x"), 0o600))
	testkit.NoError(t, os.WriteFile(filepath.Join(dir, "ot-manager-bad.db"), []byte("x"), 0o600))
	testkit.NoError(t, os.WriteFile(filepath.Join(dir, "ot-manager-20260101-000000.bak"), []byte("x"), 0o600))
	testkit.NoError(t, os.Mkdir(filepath.Join(dir, "ot-manager-20260101-000000.db"), 0o700))
	testkit.Eq(t, "only backups are listed", len(testkit.Must(List(dir)).At(t)), 3)
}

func TestListOfAFolderThatDoesNotExistIsEmpty(t *testing.T) {
	testkit.Eq(t, "none", len(testkit.Must(List(filepath.Join(t.TempDir(), "nope"))).At(t)), 0)
}

func TestKeepAndListReportWhatGoesWrong(t *testing.T) {
	boom := errors.New("boom")
	_, err := Keep(ctx, t.TempDir(), func(context.Context) ([]byte, error) { return nil, boom }, time.Now(), 3)
	testkit.ErrIs(t, "snapshot", err, boom)
	file := filepath.Join(t.TempDir(), "file")
	testkit.NoError(t, os.WriteFile(file, []byte("x"), 0o600))
	_, err = Keep(ctx, filepath.Join(file, "sub"), snap("x"), time.Now(), 3)
	testkit.Fails(t, "folder", err)
	_, err = List(file)
	testkit.Fails(t, "not a folder", err)
	dir := t.TempDir()
	testkit.NoError(t, os.WriteFile(filepath.Join(dir, "ot-manager-20260101-000000.db"), []byte("x"), 0o600))
	testkit.NoError(t, os.Chmod(dir, 0o500))
	_, err = Keep(ctx, dir, snap("x"), time.Date(2026, 1, 2, 0, 0, 0, 0, time.Local), 1)
	testkit.Fails(t, "cannot write or remove", err)
	testkit.NoError(t, os.Chmod(dir, 0o700))
}

func TestAnOldBackupThatCannotBeRemovedOrReadIsReported(t *testing.T) {
	dir := t.TempDir()
	day := time.Date(2026, 11, 30, 9, 0, 0, 0, time.Local)
	testkit.Must(Keep(ctx, dir, snap("x"), day, 5)).At(t)
	removeFile = func(string) error { return errors.New("busy") }
	t.Cleanup(func() { removeFile = os.Remove })
	_, err := Keep(ctx, dir, snap("x"), day.Add(time.Hour), 1)
	testkit.Fails(t, "remove", err)
	infoOf = func(os.DirEntry) (os.FileInfo, error) { return nil, errors.New("gone") }
	t.Cleanup(func() { infoOf = func(e os.DirEntry) (os.FileInfo, error) { return e.Info() } })
	_, err = List(dir)
	testkit.Fails(t, "info", err)
	_, err = Keep(ctx, dir, snap("x"), day.Add(2*time.Hour), 1)
	testkit.Fails(t, "list after writing", err)
}
