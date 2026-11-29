package store

import (
	"errors"
	"testing"
	"time"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func TestReplaceFileKeepsOnlyTheLatestRows(t *testing.T) {
	s := newStore(t)
	if _, err := s.FileInfo(ctx, KindOvertime); !errors.Is(err, ErrNotFound) {
		t.Fatalf("no file yet: %v", err)
	}
	first := []Row{{202611, `[1]`}, {202610, `[2]`}}
	if err := s.ReplaceFile(ctx, KindOvertime, "a.xls", first); err != nil {
		t.Fatal(err)
	}
	if err := s.ReplaceFile(ctx, KindOvertime, "b.xls", []Row{{202611, `[3]`}}); err != nil {
		t.Fatal(err)
	}
	f, err := s.FileInfo(ctx, KindOvertime)
	if err != nil || f.Name != "b.xls" || time.Since(f.ImportedAt) > time.Minute {
		t.Fatalf("file = %+v err = %v", f, err)
	}
	all, err := s.Rows(ctx, KindOvertime, 0)
	if err != nil || len(all) != 1 || all[0].Data != "[3]" {
		t.Fatalf("rows = %+v err = %v", all, err)
	}
}

func importBoth(t *testing.T, s *Store) {
	t.Helper()
	testkit.NoError(t, s.ReplaceFile(ctx, KindOvertime, "ot.xls", []Row{{202610, `[1]`}, {202611, `[2]`}}))
	testkit.NoError(t, s.ReplaceFile(ctx, KindAttendance, "bcc.xls", []Row{{202609, `[3]`}, {202611, `[4]`}, {202611, `[5]`}}))
}

func TestRowsPerKindAndMonth(t *testing.T) {
	s := newStore(t)
	importBoth(t, s)
	count := func(k Kind, month int) int { return len(testkit.Must(s.Rows(ctx, k, month)).At(t)) }
	testkit.Eq(t, "ot all", count(KindOvertime, 0), 2)
	testkit.Eq(t, "ot month", count(KindOvertime, 202611), 1)
	testkit.Eq(t, "att all", count(KindAttendance, 0), 3)
	testkit.Eq(t, "att month", count(KindAttendance, 202611), 2)
	testkit.Eq(t, "att other month", count(KindAttendance, 202601), 0)
}

func TestMonthsAndDeletingTheFiles(t *testing.T) {
	s := newStore(t)
	importBoth(t, s)
	months := testkit.Must(s.Months(ctx)).At(t)
	testkit.Eq(t, "months", [3]int{len(months), months[0], months[2]}, [3]int{3, 202609, 202611})
	testkit.NoError(t, s.DeleteFile(ctx, KindAttendance))
	testkit.NoError(t, s.DeleteFile(ctx, KindOvertime))
	testkit.Eq(t, "months after", len(testkit.Must(s.Months(ctx)).At(t)), 0)
}

func TestUnknownKind(t *testing.T) {
	s := newStore(t)
	if err := s.ReplaceFile(ctx, "x", "n", nil); !errors.Is(err, ErrUnknownKind) {
		t.Fatalf("replace: %v", err)
	}
	if err := s.DeleteFile(ctx, "x"); !errors.Is(err, ErrUnknownKind) {
		t.Fatalf("delete: %v", err)
	}
	if _, err := s.Rows(ctx, "x", 0); !errors.Is(err, ErrUnknownKind) {
		t.Fatalf("rows: %v", err)
	}
}

func TestReplaceAndDeleteReportDatabaseFailures(t *testing.T) {
	triggers := map[string]string{
		"insert row": `CREATE TRIGGER t BEFORE INSERT ON ot_rows BEGIN SELECT RAISE(ABORT, 'no'); END`,
		"clear rows": `CREATE TRIGGER t BEFORE DELETE ON ot_rows BEGIN SELECT RAISE(ABORT, 'no'); END`,
		"put file":   `CREATE TRIGGER t BEFORE INSERT ON files BEGIN SELECT RAISE(ABORT, 'no'); END`,
	}
	for name, trigger := range triggers {
		s := newStore(t)
		if err := s.ReplaceFile(ctx, KindOvertime, "seed.xls", []Row{{202611, `[1]`}}); err != nil {
			t.Fatal(err)
		}
		if _, err := s.db.ExecContext(ctx, trigger); err != nil {
			t.Fatal(err)
		}
		if err := s.ReplaceFile(ctx, KindOvertime, "n.xls", []Row{{202611, `[2]`}}); err == nil {
			t.Errorf("%s: replace must fail", name)
		}
	}
	s := newStore(t)
	if err := s.ReplaceFile(ctx, KindOvertime, "seed.xls", []Row{{202611, `[1]`}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.ExecContext(ctx, `CREATE TRIGGER t BEFORE DELETE ON ot_rows BEGIN SELECT RAISE(ABORT, 'no'); END`); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteFile(ctx, KindOvertime); err == nil {
		t.Error("delete must fail")
	}
}

func TestCorruptImportTimeIsReported(t *testing.T) {
	s := newStore(t)
	if _, err := s.db.ExecContext(ctx, `INSERT INTO files (kind, name, imported_at) VALUES ('ot', 'n', 'yesterday')`); err != nil {
		t.Fatal(err)
	}
	if _, err := s.FileInfo(ctx, KindOvertime); err == nil {
		t.Fatal("expected a parse error")
	}
}
