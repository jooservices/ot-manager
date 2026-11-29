package store

import (
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func populated(t *testing.T) *Store {
	t.Helper()
	s := newStore(t)
	dept := newDept(t, s, "BTR", "Bảo trì")
	testkit.Must(s.CreateEmployee(ctx, Employee{Code: "BTR001", Name: "An", DeptID: dept, Salary: 10})).At(t)
	testkit.NoError(t, s.SaveHoliday(ctx, Holiday{Day: "2026-01-01", Name: "Tết", Src: "law"}))
	testkit.NoError(t, s.PutSetting(ctx, "rules", "x"))
	testkit.NoError(t, s.ReplaceFile(ctx, KindOvertime, "ot.xls", []Row{{Month: 202607, Data: `[1]`}}))
	testkit.NoError(t, s.ReplaceFile(ctx, KindAttendance, "bcc.xls", []Row{{Month: 202607, Data: `[2]`}, {Month: 202607, Data: `[3]`}}))
	return s
}

func TestBackupCanBeRestoredIntoAnotherStore(t *testing.T) {
	data := testkit.Must(populated(t).Backup(ctx)).At(t)
	other := newStore(t)
	newDept(t, other, "OLD", "Phòng cũ")
	testkit.NoError(t, other.Restore(ctx, data))
	depts := testkit.Must(other.Departments(ctx)).At(t)
	testkit.Eq(t, "departments", [2]any{len(depts), depts[0].Key}, [2]any{1, "BTR"})
	testkit.Eq(t, "employees", len(testkit.Must(other.Employees(ctx)).At(t)), 1)
	testkit.Eq(t, "holidays", len(testkit.Must(other.Holidays(ctx)).At(t)), 1)
	testkit.Eq(t, "overtime rows", testkit.Must(other.RowCount(ctx, KindOvertime)).At(t), 1)
	testkit.Eq(t, "attendance rows", testkit.Must(other.RowCount(ctx, KindAttendance)).At(t), 2)
	v, ok, _ := other.Setting(ctx, "rules")
	testkit.Eq(t, "setting", [2]any{v, ok}, [2]any{"x", true})
}

func TestAfterARestoreNewRowsContinueTheNumbering(t *testing.T) {
	data := testkit.Must(populated(t).Backup(ctx)).At(t)
	other := newStore(t)
	testkit.NoError(t, other.Restore(ctx, data))
	id := newDept(t, other, "KHO", "Kho")
	testkit.Eq(t, "next id", id, int64(2))
}

func TestRestoreRefusesWhatIsNotABackup(t *testing.T) {
	s := populated(t)
	testkit.ErrIs(t, "random bytes", s.Restore(ctx, []byte("not a database at all, just text")), ErrBadBackup)
	testkit.Eq(t, "unchanged", len(testkit.Must(s.Employees(ctx)).At(t)), 1)
}

func TestRestoreRefusesAnotherSchemaVersion(t *testing.T) {
	other := newStore(t)
	testkit.Must(other.db.ExecContext(ctx, "PRAGMA user_version = 99")).At(t)
	data := testkit.Must(other.Backup(ctx)).At(t)
	testkit.ErrIs(t, "version", populated(t).Restore(ctx, data), ErrBadBackup)
}

func TestRestoreRollsBackWhenATableIsMissing(t *testing.T) {
	broken := newStore(t)
	testkit.Must(broken.db.ExecContext(ctx, "DROP TABLE holidays")).At(t)
	data := testkit.Must(broken.Backup(ctx)).At(t)
	s := populated(t)
	testkit.Fails(t, "missing table", s.Restore(ctx, data))
	testkit.Eq(t, "unchanged", len(testkit.Must(s.Holidays(ctx)).At(t)), 1)
}

func TestBackupAndRestoreOnAClosedStoreFail(t *testing.T) {
	s := newStore(t)
	data := testkit.Must(s.Backup(ctx)).At(t)
	testkit.NoError(t, s.Close())
	_, err := s.Backup(ctx)
	testkit.Fails(t, "backup", err)
	testkit.Fails(t, "restore", s.Restore(ctx, data))
}

func TestTemporaryDirectoryFailuresAreReturned(t *testing.T) {
	boom := errors.New("disk full")
	old := makeTemp
	makeTemp = func(string, string) (string, error) { return "", boom }
	t.Cleanup(func() { makeTemp = old })
	s := newStore(t)
	_, err := s.Backup(ctx)
	testkit.ErrIs(t, "backup", err, boom)
	testkit.ErrIs(t, "restore", s.Restore(ctx, nil), boom)
}

func TestRestoreFailsWhenTheTemporaryFileCannotBeWritten(t *testing.T) {
	old := makeTemp
	makeTemp = func(string, string) (string, error) { return "/nonexistent-directory-for-test", nil }
	t.Cleanup(func() { makeTemp = old })
	testkit.Fails(t, "write", newStore(t).Restore(ctx, []byte("x")))
}

func TestRowCountOfAnUnknownKind(t *testing.T) {
	_, err := newStore(t).RowCount(ctx, "other")
	testkit.ErrIs(t, "kind", err, ErrUnknownKind)
}

func TestRowCountOnAClosedStoreFails(t *testing.T) {
	s := newStore(t)
	testkit.NoError(t, s.Close())
	for _, k := range []Kind{KindOvertime, KindAttendance} {
		_, err := s.RowCount(ctx, k)
		testkit.Fails(t, string(k), err)
	}
}

func TestFingerprintFollowsTheData(t *testing.T) {
	s := populated(t)
	first := testkit.Must(s.Fingerprint(ctx)).At(t)
	testkit.Eq(t, "stable", testkit.Must(s.Fingerprint(ctx)).At(t), first)
	testkit.NoError(t, s.PutSetting(ctx, "seed_fingerprint", first))
	testkit.Eq(t, "its own setting is left out", testkit.Must(s.Fingerprint(ctx)).At(t), first)
	testkit.NoError(t, s.SaveHoliday(ctx, Holiday{Day: "2026-05-01", Name: "x", Src: "y"}))
	testkit.Eq(t, "changed", testkit.Must(s.Fingerprint(ctx)).At(t) != first, true)
	other := populated(t)
	testkit.Eq(t, "same data, same fingerprint", testkit.Must(other.Fingerprint(ctx)).At(t), first)
}

func TestFingerprintOnAClosedStoreFails(t *testing.T) {
	s := newStore(t)
	testkit.NoError(t, s.Close())
	_, err := s.Fingerprint(ctx)
	testkit.Fails(t, "closed", err)
}

func TestABackupOfAnOlderVersionIsBroughtUpToDate(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "old.db")
	raw := testkit.Must(sql.Open("sqlite", "file:"+path)).At(t)
	first := testkit.Must(schemaFS.ReadFile("schema/001_init.sql")).At(t)
	testkit.Must(raw.ExecContext(ctx, string(first)+"\nPRAGMA user_version = 1;\nINSERT INTO departments (key, name, sat_off, sun_off) VALUES ('BTR','Bảo trì',0,1);\nINSERT INTO holidays (day, name, src) VALUES ('2026-01-01','Tết','law');")).At(t)
	testkit.NoError(t, raw.Close())
	data := testkit.Must(os.ReadFile(path)).At(t)
	s := newStore(t)
	testkit.NoError(t, s.Restore(ctx, data))
	testkit.Eq(t, "the data came along", len(testkit.Must(s.Departments(ctx)).At(t)), 1)
	testkit.NoError(t, s.Log(ctx, LogEntry{Action: "x"}))
	testkit.NoError(t, s.AddRows(ctx, KindOvertime, "a", "", []Row{{Month: 1, Data: "[1]"}}, nil))
	testkit.Eq(t, "the newer tables work", len(testkit.Must(s.Batches(ctx, KindOvertime)).At(t)), 1)
}
