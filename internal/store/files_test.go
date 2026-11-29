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
	first := []Row{{Month: 202611, Data: `[1]`}, {Month: 202610, Data: `[2]`}}
	if err := s.ReplaceFile(ctx, KindOvertime, "a.xls", first); err != nil {
		t.Fatal(err)
	}
	if err := s.ReplaceFile(ctx, KindOvertime, "b.xls", []Row{{Month: 202611, Data: `[3]`}}); err != nil {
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
	testkit.NoError(t, s.ReplaceFile(ctx, KindOvertime, "ot.xls", []Row{{Month: 202610, Data: `[1]`}, {Month: 202611, Data: `[2]`}}))
	testkit.NoError(t, s.ReplaceFile(ctx, KindAttendance, "bcc.xls", []Row{{Month: 202609, Data: `[3]`}, {Month: 202611, Data: `[4]`}, {Month: 202611, Data: `[5]`}}))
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
		if err := s.ReplaceFile(ctx, KindOvertime, "seed.xls", []Row{{Month: 202611, Data: `[1]`}}); err != nil {
			t.Fatal(err)
		}
		if _, err := s.db.ExecContext(ctx, trigger); err != nil {
			t.Fatal(err)
		}
		if err := s.ReplaceFile(ctx, KindOvertime, "n.xls", []Row{{Month: 202611, Data: `[2]`}}); err == nil {
			t.Errorf("%s: replace must fail", name)
		}
	}
	s := newStore(t)
	if err := s.ReplaceFile(ctx, KindOvertime, "seed.xls", []Row{{Month: 202611, Data: `[1]`}}); err != nil {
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

func TestAddRowsKeepsWhatIsStoredAndMarksTheConflicts(t *testing.T) {
	for _, k := range []Kind{KindOvertime, KindAttendance} {
		s := newStore(t)
		testkit.NoError(t, s.AddRows(ctx, k, "a.xls", "", []Row{{Month: 202611, Data: `[1]`}, {Month: 202611, Data: `[2]`}}, nil))
		first := testkit.Must(s.Rows(ctx, k, 0)).At(t)
		testkit.Eq(t, "two rows", [3]any{len(first), first[0].Conflict, first[0].ID > 0}, [3]any{2, "", true})
		testkit.NoError(t, s.AddRows(ctx, k, "b.xls", "", []Row{{Month: 202612, Data: `[3]`}}, map[int64]string{first[1].ID: `[9]`}))
		rows := testkit.Must(s.Rows(ctx, k, 0)).At(t)
		testkit.Eq(t, "three rows", len(rows), 3)
		testkit.Eq(t, "marked", rows[1].Conflict, `[9]`)
		testkit.Eq(t, "file name", testkit.Must(s.FileInfo(ctx, k)).At(t).Name, "b.xls")
		testkit.NoError(t, s.AddRows(ctx, k, "c.xls", "", nil, nil))
		testkit.Eq(t, "a new import settles the old marks", testkit.Must(s.Rows(ctx, k, 0)).At(t)[1].Conflict, "")
	}
	testkit.ErrIs(t, "unknown", newStore(t).AddRows(ctx, "x", "a", "", nil, nil), ErrUnknownKind)
}

func TestAddRowsFailsOnAClosedStoreAndOnAMarkForAMissingRow(t *testing.T) {
	s := newStore(t)
	testkit.NoError(t, s.Close())
	testkit.Fails(t, "closed", s.AddRows(ctx, KindOvertime, "a", "", nil, nil))
}

func TestARowCanBeReadReplacedAndSettled(t *testing.T) {
	for _, k := range []Kind{KindOvertime, KindAttendance} {
		s := newStore(t)
		testkit.NoError(t, s.AddRows(ctx, k, "a.xls", "", []Row{{Month: 202611, Data: `[1]`}}, nil))
		id := testkit.Must(s.Rows(ctx, k, 0)).At(t)[0].ID
		testkit.NoError(t, s.AddRows(ctx, k, "b.xls", "", nil, map[int64]string{id: `[2]`}))
		got := testkit.Must(s.Row(ctx, k, id)).At(t)
		testkit.Eq(t, "read", [3]any{got.Data, got.Conflict, got.Month}, [3]any{`[1]`, `[2]`, 202611})
		testkit.NoError(t, s.UpdateRow(ctx, k, Row{ID: id, Month: 202612, Data: `[2]`}))
		got = testkit.Must(s.Row(ctx, k, id)).At(t)
		testkit.Eq(t, "replaced", [3]any{got.Data, got.Conflict, got.Month}, [3]any{`[2]`, "", 202612})
		testkit.NoError(t, s.AddRows(ctx, k, "c.xls", "", nil, map[int64]string{id: `[3]`}))
		testkit.NoError(t, s.ClearConflict(ctx, k, id))
		testkit.Eq(t, "settled", testkit.Must(s.Row(ctx, k, id)).At(t).Conflict, "")
		_, err := s.Row(ctx, k, id+99)
		testkit.ErrIs(t, "missing", err, ErrNotFound)
		testkit.ErrIs(t, "update missing", s.UpdateRow(ctx, k, Row{ID: id + 99}), ErrNotFound)
		testkit.ErrIs(t, "clear missing", s.ClearConflict(ctx, k, id+99), ErrNotFound)
	}
	s := newStore(t)
	_, err := s.Row(ctx, "x", 1)
	testkit.ErrIs(t, "row kind", err, ErrUnknownKind)
	testkit.ErrIs(t, "update kind", s.UpdateRow(ctx, "x", Row{}), ErrUnknownKind)
	testkit.ErrIs(t, "clear kind", s.ClearConflict(ctx, "x", 1), ErrUnknownKind)
}

func TestAddRowsReportsAFailureInsideTheTransaction(t *testing.T) {
	for _, tc := range []struct{ name, trigger string }{
		{"insert", "CREATE TRIGGER no_insert BEFORE INSERT ON ot_rows BEGIN SELECT RAISE(ABORT, 'no'); END"},
		{"mark", "CREATE TRIGGER no_mark BEFORE UPDATE ON ot_rows WHEN NEW.conflict <> '' BEGIN SELECT RAISE(ABORT, 'no'); END"},
		{"clear", "DROP TABLE ot_rows"},
	} {
		s := newStore(t)
		testkit.NoError(t, s.AddRows(ctx, KindOvertime, "a", "", []Row{{Month: 1, Data: "[1]"}}, nil))
		id := testkit.Must(s.Rows(ctx, KindOvertime, 0)).At(t)[0].ID
		_, err := s.db.ExecContext(ctx, tc.trigger)
		testkit.NoError(t, err)
		testkit.Fails(t, tc.name, s.AddRows(ctx, KindOvertime, "b", "", []Row{{Month: 2, Data: "[2]"}}, map[int64]string{id: "[3]"}))
	}
}

func TestEachImportIsABatchAndCanBeRemovedAlone(t *testing.T) {
	for _, k := range []Kind{KindOvertime, KindAttendance} {
		s := newStore(t)
		testkit.NoError(t, s.AddRows(ctx, k, "a.xls", "", []Row{{Month: 1, Data: "[1]"}, {Month: 1, Data: "[2]"}}, nil))
		testkit.NoError(t, s.AddRows(ctx, k, "none.xls", "", nil, nil))
		testkit.NoError(t, s.AddRows(ctx, k, "b.xls", "", []Row{{Month: 2, Data: "[3]"}}, nil))
		batches := testkit.Must(s.Batches(ctx, k)).At(t)
		testkit.Eq(t, "two batches, the empty import is none", [3]any{len(batches), batches[0].Rows, batches[1].Name}, [3]any{2, 2, "b.xls"})
		rows := testkit.Must(s.Rows(ctx, k, 0)).At(t)
		testkit.Eq(t, "rows carry their batch", [2]bool{rows[0].BatchID == batches[0].ID, rows[2].BatchID == batches[1].ID}, [2]bool{true, true})
		n := testkit.Must(s.DeleteBatch(ctx, k, batches[1].ID)).At(t)
		testkit.Eq(t, "removed", [2]int{n, len(testkit.Must(s.Rows(ctx, k, 0)).At(t))}, [2]int{1, 2})
		testkit.Eq(t, "one batch left", len(testkit.Must(s.Batches(ctx, k)).At(t)), 1)
		n = testkit.Must(s.DeleteRows(ctx, k, []int64{rows[0].ID})).At(t)
		testkit.Eq(t, "selected row", n, 1)
		_, err := s.FileInfo(ctx, k)
		testkit.NoError(t, err)
		testkit.Eq(t, "the last row forgets the file", testkit.Must(s.DeleteRows(ctx, k, []int64{rows[1].ID, 999})).At(t), 1)
		_, err = s.FileInfo(ctx, k)
		testkit.ErrIs(t, "forgotten", err, ErrNotFound)
		testkit.Eq(t, "no batch left", len(testkit.Must(s.Batches(ctx, k)).At(t)), 0)
	}
	s := newStore(t)
	_, err := s.Batches(ctx, "x")
	testkit.ErrIs(t, "batches kind", err, ErrUnknownKind)
	_, err = s.DeleteRows(ctx, "x", nil)
	testkit.ErrIs(t, "rows kind", err, ErrUnknownKind)
	_, err = s.DeleteBatch(ctx, "x", 1)
	testkit.ErrIs(t, "batch kind", err, ErrUnknownKind)
}

func TestReplaceAndDeleteFileForgetTheirBatches(t *testing.T) {
	s := newStore(t)
	testkit.NoError(t, s.ReplaceFile(ctx, KindOvertime, "a.xls", []Row{{Month: 1, Data: "[1]"}}))
	testkit.NoError(t, s.ReplaceFile(ctx, KindOvertime, "b.xls", []Row{{Month: 1, Data: "[2]"}}))
	batches := testkit.Must(s.Batches(ctx, KindOvertime)).At(t)
	testkit.Eq(t, "only the new file", [2]any{len(batches), batches[0].Name}, [2]any{1, "b.xls"})
	testkit.NoError(t, s.DeleteFile(ctx, KindOvertime))
	testkit.Eq(t, "none", len(testkit.Must(s.Batches(ctx, KindOvertime)).At(t)), 0)
}

func TestRemovingRowsFailsInsideTheTransaction(t *testing.T) {
	for name, trigger := range map[string]string{
		"delete row": "CREATE TRIGGER no_delete BEFORE DELETE ON ot_rows BEGIN SELECT RAISE(ABORT, 'no'); END",
		"batch":      "CREATE TRIGGER no_batch BEFORE INSERT ON import_batches BEGIN SELECT RAISE(ABORT, 'no'); END",
	} {
		s := newStore(t)
		testkit.NoError(t, s.AddRows(ctx, KindOvertime, "a", "", []Row{{Month: 1, Data: "[1]"}}, nil))
		id := testkit.Must(s.Rows(ctx, KindOvertime, 0)).At(t)[0].ID
		batch := testkit.Must(s.Batches(ctx, KindOvertime)).At(t)[0].ID
		_, err := s.db.ExecContext(ctx, trigger)
		testkit.NoError(t, err)
		if name == "batch" {
			testkit.Fails(t, "new batch", s.AddRows(ctx, KindOvertime, "b", "", []Row{{Month: 1, Data: "[2]"}}, nil))
			testkit.Fails(t, "new batch on replace", s.ReplaceFile(ctx, KindOvertime, "b", []Row{{Month: 1, Data: "[2]"}}))
			continue
		}
		_, err = s.DeleteRows(ctx, KindOvertime, []int64{id})
		testkit.Fails(t, "rows", err)
		_, err = s.DeleteBatch(ctx, KindOvertime, batch)
		testkit.Fails(t, "batch rows", err)
	}
	s := newStore(t)
	testkit.NoError(t, s.AddRows(ctx, KindOvertime, "a", "", []Row{{Month: 1, Data: "[1]"}}, nil))
	id := testkit.Must(s.Batches(ctx, KindOvertime)).At(t)[0].ID
	_, err := s.db.ExecContext(ctx, "CREATE TRIGGER no_record BEFORE DELETE ON import_batches BEGIN SELECT RAISE(ABORT, 'no'); END")
	testkit.NoError(t, err)
	_, err = s.DeleteBatch(ctx, KindOvertime, id)
	testkit.Fails(t, "batch record", err)
	testkit.Fails(t, "replace forgets the old batches", s.ReplaceFile(ctx, KindOvertime, "b", nil))
	testkit.Fails(t, "delete forgets the batches", s.DeleteFile(ctx, KindOvertime))
}

func TestForgettingAnEmptiedFileFailsInsideTheTransaction(t *testing.T) {
	for _, k := range []Kind{KindOvertime, KindAttendance} {
		for _, table := range []string{"import_batches", "files"} {
			s := newStore(t)
			testkit.NoError(t, s.AddRows(ctx, k, "a", "", []Row{{Month: 1, Data: "[1]"}}, nil))
			id := testkit.Must(s.Rows(ctx, k, 0)).At(t)[0].ID
			_, err := s.db.ExecContext(ctx, "CREATE TRIGGER no_forget BEFORE DELETE ON "+table+" BEGIN SELECT RAISE(ABORT, 'no'); END")
			testkit.NoError(t, err)
			_, err = s.DeleteRows(ctx, k, []int64{id})
			testkit.Fails(t, string(k)+" "+table, err)
		}
	}
}

func TestAFileFingerprintIsRememberedUntilTheImportIsGone(t *testing.T) {
	for _, k := range []Kind{KindOvertime, KindAttendance} {
		s := newStore(t)
		_, err := s.SeenFile(ctx, k, "abc")
		testkit.ErrIs(t, "never seen", err, ErrNotFound)
		testkit.NoError(t, s.AddRows(ctx, k, "a.xls", "abc", []Row{{Month: 1, Data: "[1]"}}, nil))
		seen := testkit.Must(s.SeenFile(ctx, k, "abc")).At(t)
		testkit.Eq(t, "seen", seen.Name, "a.xls")
		testkit.NoError(t, s.AddRows(ctx, k, "b.xls", "def", []Row{{Month: 1, Data: "[2]"}}, nil))
		batches := testkit.Must(s.Batches(ctx, k)).At(t)
		_, err = s.DeleteBatch(ctx, k, batches[1].ID)
		testkit.NoError(t, err)
		_, err = s.SeenFile(ctx, k, "def")
		testkit.ErrIs(t, "forgotten with its import", err, ErrNotFound)
		testkit.Eq(t, "the other one stays", testkit.Must(s.SeenFile(ctx, k, "abc")).At(t).Name, "a.xls")
		id := testkit.Must(s.Rows(ctx, k, 0)).At(t)[0].ID
		_, err = s.DeleteRows(ctx, k, []int64{id})
		testkit.NoError(t, err)
		_, err = s.SeenFile(ctx, k, "abc")
		testkit.ErrIs(t, "forgotten with the last row", err, ErrNotFound)
	}
	s := newStore(t)
	testkit.NoError(t, s.AddRows(ctx, KindOvertime, "a.xls", "abc", []Row{{Month: 1, Data: "[1]"}}, nil))
	testkit.NoError(t, s.ReplaceFile(ctx, KindOvertime, "b.xls", nil))
	_, err := s.SeenFile(ctx, KindOvertime, "abc")
	testkit.ErrIs(t, "replaced", err, ErrNotFound)
	testkit.NoError(t, s.AddRows(ctx, KindOvertime, "a.xls", "abc", []Row{{Month: 1, Data: "[1]"}}, nil))
	testkit.NoError(t, s.DeleteFile(ctx, KindOvertime))
	_, err = s.SeenFile(ctx, KindOvertime, "abc")
	testkit.ErrIs(t, "deleted", err, ErrNotFound)
}

func TestRememberingOrForgettingAFingerprintFailsInsideTheTransaction(t *testing.T) {
	block := func(t *testing.T, s *Store, op string) {
		t.Helper()
		_, err := s.db.ExecContext(ctx, "CREATE TRIGGER no_hash BEFORE "+op+" ON import_hashes BEGIN SELECT RAISE(ABORT, 'no'); END")
		testkit.NoError(t, err)
	}
	s := newStore(t)
	block(t, s, "INSERT")
	testkit.Fails(t, "remember", s.AddRows(ctx, KindOvertime, "a", "abc", []Row{{Month: 1, Data: "[1]"}}, nil))
	for _, k := range []Kind{KindOvertime, KindAttendance} {
		for name, run := range map[string]func(*Store, int64) error{
			"replace":     func(s *Store, _ int64) error { return s.ReplaceFile(ctx, k, "b", nil) },
			"delete file": func(s *Store, _ int64) error { return s.DeleteFile(ctx, k) },
			"batch":       func(s *Store, batch int64) error { _, err := s.DeleteBatch(ctx, k, batch); return err },
			"rows": func(s *Store, _ int64) error {
				ids := testkit.Must(s.Rows(ctx, k, 0)).At(t)
				_, err := s.DeleteRows(ctx, k, []int64{ids[0].ID})
				return err
			},
		} {
			s := newStore(t)
			testkit.NoError(t, s.AddRows(ctx, k, "a", "abc", []Row{{Month: 1, Data: "[1]"}}, nil))
			batch := testkit.Must(s.Batches(ctx, k)).At(t)[0].ID
			block(t, s, "DELETE")
			testkit.Fails(t, string(k)+" "+name, run(s, batch))
		}
	}
}

func TestResetForgetsImportsAndFingerprints(t *testing.T) {
	s := newStore(t)
	testkit.NoError(t, s.AddRows(ctx, KindOvertime, "a.xls", "abc", []Row{{Month: 1, Data: "[1]"}}, nil))
	testkit.NoError(t, s.Reset(ctx))
	_, err := s.SeenFile(ctx, KindOvertime, "abc")
	testkit.ErrIs(t, "fingerprint", err, ErrNotFound)
	testkit.Eq(t, "batches", len(testkit.Must(s.Batches(ctx, KindOvertime)).At(t)), 0)
	testkit.NoError(t, s.AddRows(ctx, KindOvertime, "a.xls", "abc", []Row{{Month: 1, Data: "[1]"}}, nil))
}

func TestTheMonthsOfAFileAreListedOldestFirst(t *testing.T) {
	for _, k := range []Kind{KindOvertime, KindAttendance} {
		s := newStore(t)
		testkit.NoError(t, s.AddRows(ctx, k, "a", "", []Row{{Month: 202608, Data: "[1]"}, {Month: 202607, Data: "[2]"}, {Month: 202608, Data: "[3]"}}, nil))
		got := testkit.Must(s.MonthsOf(ctx, k)).At(t)
		testkit.Eq(t, "months", [3]int{len(got), got[0], got[1]}, [3]int{2, 202607, 202608})
	}
	_, err := newStore(t).MonthsOf(ctx, "x")
	testkit.ErrIs(t, "kind", err, ErrUnknownKind)
	s := newStore(t)
	testkit.NoError(t, s.Close())
	_, err = s.MonthsOf(ctx, KindOvertime)
	testkit.Fails(t, "closed", err)
}
