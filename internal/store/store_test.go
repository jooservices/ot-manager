package store

import (
	"context"
	"database/sql"
	"errors"
	"io/fs"
	"path/filepath"
	"testing"
	"testing/fstest"
	"time"

	"github.com/jooservices/ot-manager/internal/store/sqlcgen"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

func newStore(t *testing.T) *Store {
	t.Helper()
	s, err := Open(ctx, ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.Close() })
	return s
}

// bareStore is an open database with no schema applied.
func bareStore(t *testing.T) *Store {
	t.Helper()
	db, err := sql.Open("sqlite", "file::memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { _ = db.Close() })
	return &Store{db: db, q: sqlcgen.New(db)}
}

func closedStore(t *testing.T) *Store {
	t.Helper()
	s := newStore(t)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	return s
}

func TestOpenMigratesOnceAndKeepsData(t *testing.T) {
	path := filepath.Join(t.TempDir(), "ot.db")
	s, err := Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	testkit.Must(s.CreateDepartment(ctx, Department{Key: "BTR", Name: "Bảo trì"})).At(t)
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	again, err := Open(ctx, path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = again.Close() }()
	ds, err := again.Departments(ctx)
	if err != nil || len(ds) != 1 || ds[0].Key != "BTR" {
		t.Fatalf("departments = %+v, err = %v", ds, err)
	}
}

func TestOpenReportsADriverFailure(t *testing.T) {
	boom := errors.New("driver missing")
	openDB = func(string, string) (*sql.DB, error) { return nil, boom }
	defer func() { openDB = sql.Open }()
	if _, err := Open(ctx, ":memory:"); !errors.Is(err, boom) {
		t.Fatalf("err = %v", err)
	}
}

func TestOpenFailsForAnUnusablePath(t *testing.T) {
	if _, err := Open(ctx, filepath.Join(t.TempDir(), "missing", "dir", "ot.db")); err == nil {
		t.Fatal("expected an error")
	}
}

func TestMigrateErrors(t *testing.T) {
	good := fstest.MapFS{"s/001.sql": {Data: []byte("CREATE TABLE a (x INTEGER);")}}
	cases := map[string]struct {
		fsys fs.FS
		dir  string
	}{
		"missing directory": {good, "nope"},
		"unreadable file":   {readDirOnly{good}, "s"},
		"bad script":        {fstest.MapFS{"s/001.sql": {Data: []byte("NOT SQL")}}, "s"},
	}
	for name, c := range cases {
		if err := bareStore(t).migrate(ctx, c.fsys, c.dir); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
	if err := closedStore(t).migrate(ctx, good, "s"); err == nil {
		t.Error("closed store: expected an error")
	}
	bare := bareStore(t)
	for i := 0; i < 2; i++ { // applying twice must not fail: the second run finds nothing to do
		if err := bare.migrate(ctx, good, "s"); err != nil {
			t.Fatalf("run %d: %v", i+1, err)
		}
	}
}

// readDirOnly lists files but cannot read them.
type readDirOnly struct{ inner fstest.MapFS }

func (r readDirOnly) Open(name string) (fs.File, error) {
	if name == "s" || name == "." {
		return r.inner.Open(name)
	}
	return nil, errors.New("unreadable")
}

func TestTransactionRollsBackAndReports(t *testing.T) {
	s := newStore(t)
	boom := errors.New("boom")
	err := s.tx(ctx, func(q *sqlcgen.Queries) error {
		if err := q.PutFile(ctx, sqlcgen.PutFileParams{Kind: "ot", Name: "a", ImportedAt: "x"}); err != nil {
			return err
		}
		return boom
	})
	if !errors.Is(err, boom) {
		t.Fatalf("err = %v", err)
	}
	if _, err := s.FileInfo(ctx, KindOvertime); !errors.Is(err, ErrNotFound) {
		t.Fatalf("the failed transaction must leave nothing behind: %v", err)
	}
	if err := closedStore(t).tx(ctx, func(*sqlcgen.Queries) error { return nil }); err == nil {
		t.Fatal("begin on a closed store must fail")
	}
}

func TestTranslateAndAffected(t *testing.T) {
	other := errors.New("other")
	if translate(nil) != nil || translate(other) != other {
		t.Fatal("nil and unknown errors pass through")
	}
	if err := affected(0, nil); !errors.Is(err, ErrNotFound) {
		t.Fatalf("affected 0 = %v", err)
	}
	if err := affected(1, nil); err != nil {
		t.Fatal(err)
	}
	if err := affected(1, other); err != other {
		t.Fatalf("affected error = %v", err)
	}
}

func TestSettings(t *testing.T) {
	s := newStore(t)
	_, ok, err := s.Setting(ctx, "rules")
	testkit.NoError(t, err)
	testkit.Eq(t, "missing", ok, false)
	testkit.NoError(t, s.PutSetting(ctx, "rules", "a"))
	testkit.NoError(t, s.PutSetting(ctx, "rules", "b"))
	v, ok, err := s.Setting(ctx, "rules")
	testkit.NoError(t, err)
	testkit.Eq(t, "stored", [2]any{v, ok}, [2]any{"b", true})
}

func TestResetRemovesEverythingAndRestartsIds(t *testing.T) {
	s := newStore(t)
	testkit.NoError(t, s.PutSetting(ctx, "rules", "a"))
	testkit.Must(s.CreateDepartment(ctx, Department{Key: "BTR", Name: "x"})).At(t)
	testkit.NoError(t, s.SaveHoliday(ctx, Holiday{Day: "2026-01-01", Name: "h", Src: "s"}))
	testkit.NoError(t, s.Reset(ctx))
	ds, hs := testkit.Must(s.Departments(ctx)).At(t), testkit.Must(s.Holidays(ctx)).At(t)
	_, ok, _ := s.Setting(ctx, "rules")
	testkit.Eq(t, "left", [3]any{len(ds), len(hs), ok}, [3]any{0, 0, false})
	testkit.Eq(t, "first id after reset", testkit.Must(s.CreateDepartment(ctx, Department{Key: "BTR", Name: "x"})).At(t), int64(1))
}

func TestClosedStoreReportsEveryError(t *testing.T) {
	s := closedStore(t)
	calls := map[string]func() error{
		"setting":        func() error { _, _, err := s.Setting(ctx, "k"); return err },
		"put setting":    func() error { return s.PutSetting(ctx, "k", "v") },
		"reset":          func() error { return s.Reset(ctx) },
		"departments":    func() error { _, err := s.Departments(ctx); return err },
		"department":     func() error { _, err := s.Department(ctx, 1); return err },
		"create dept":    func() error { _, err := s.CreateDepartment(ctx, Department{Key: "A", Name: "a"}); return err },
		"update dept":    func() error { return s.UpdateDepartment(ctx, Department{ID: 1}) },
		"seq":            func() error { _, err := s.NextDepartmentSeq(ctx, 1); return err },
		"delete dept":    func() error { return s.DeleteDepartment(ctx, 1) },
		"employees":      func() error { _, err := s.Employees(ctx); return err },
		"employee":       func() error { _, err := s.Employee(ctx, 1); return err },
		"create emp":     func() error { _, err := s.CreateEmployee(ctx, Employee{Name: "a"}); return err },
		"update emp":     func() error { return s.UpdateEmployee(ctx, Employee{ID: 1}) },
		"delete emp":     func() error { return s.DeleteEmployee(ctx, 1) },
		"holidays":       func() error { _, err := s.Holidays(ctx); return err },
		"save holiday":   func() error { return s.SaveHoliday(ctx, Holiday{Day: "d"}) },
		"delete holiday": func() error { return s.DeleteHoliday(ctx, "d") },
		"file info":      func() error { _, err := s.FileInfo(ctx, KindOvertime); return err },
		"replace file":   func() error { return s.ReplaceFile(ctx, KindOvertime, "n", nil) },
		"delete file":    func() error { return s.DeleteFile(ctx, KindOvertime) },
		"ot rows":        func() error { _, err := s.Rows(ctx, KindOvertime, 0); return err },
		"ot rows month":  func() error { _, err := s.Rows(ctx, KindOvertime, 202611); return err },
		"att rows":       func() error { _, err := s.Rows(ctx, KindAttendance, 0); return err },
		"att rows month": func() error { _, err := s.Rows(ctx, KindAttendance, 202611); return err },
		"months":         func() error { _, err := s.Months(ctx); return err },
	}
	for name, call := range calls {
		if err := call(); err == nil {
			t.Errorf("%s: expected an error", name)
		}
	}
}

func TestTheActivityLogKeepsEntriesNewestFirstAndSurvivesAReset(t *testing.T) {
	s := testkit.Must(Open(ctx, ":memory:")).At(t)
	t.Cleanup(func() { _ = s.Close() })
	now = func() time.Time { return time.Date(2026, 11, 30, 9, 5, 0, 0, time.FixedZone("x", 7*3600)) }
	t.Cleanup(func() { now = time.Now })
	testkit.NoError(t, s.Log(ctx, LogEntry{Action: "create", Entity: "employee", Subject: "An", Summary: "Thêm An", Detail: `{"after":1}`}))
	testkit.NoError(t, s.Log(ctx, LogEntry{Action: "delete", Entity: "employee", Subject: "An", Summary: "Xóa An"}))
	got := testkit.Must(s.LogEntries(ctx, 10)).At(t)
	testkit.Eq(t, "newest first", [3]any{len(got), got[0].Action, got[1].Detail}, [3]any{2, "delete", `{"after":1}`})
	testkit.Eq(t, "stamped in UTC", got[0].At, "2026-11-30T02:05:00Z")
	testkit.Eq(t, "limit", len(testkit.Must(s.LogEntries(ctx, 1)).At(t)), 1)
	testkit.NoError(t, s.Reset(ctx))
	testkit.Eq(t, "kept", len(testkit.Must(s.LogEntries(ctx, 10)).At(t)), 2)
}

func TestTheActivityLogFailsOnAClosedStore(t *testing.T) {
	s := testkit.Must(Open(ctx, ":memory:")).At(t)
	testkit.NoError(t, s.Close())
	testkit.Fails(t, "log", s.Log(ctx, LogEntry{}))
	_, err := s.LogEntries(ctx, 1)
	testkit.Fails(t, "entries", err)
}

func TestApprovalsAreRecordedReplacedAndWithdrawn(t *testing.T) {
	s := newStore(t)
	testkit.NoError(t, s.PutApproval(ctx, Approval{RowID: 7, Span: "1-2", At: "t1"}))
	testkit.NoError(t, s.PutApproval(ctx, Approval{RowID: 7, Span: "1-3", At: "t2"}))
	testkit.NoError(t, s.PutApproval(ctx, Approval{RowID: 9, Span: "5-6", At: "t3"}))
	got := testkit.Must(s.Approvals(ctx)).At(t)
	testkit.Eq(t, "two rows, the first replaced", [3]string{got[0].Span, got[0].At, got[1].Span}, [3]string{"1-3", "t2", "5-6"})
	testkit.NoError(t, s.DeleteApproval(ctx, 7))
	testkit.Eq(t, "one left", len(testkit.Must(s.Approvals(ctx)).At(t)), 1)
	testkit.NoError(t, s.Reset(ctx))
	testkit.Eq(t, "reset clears them", len(testkit.Must(s.Approvals(ctx)).At(t)), 0)
	testkit.NoError(t, s.Close())
	_, err := s.Approvals(ctx)
	testkit.Fails(t, "closed", err)
}
