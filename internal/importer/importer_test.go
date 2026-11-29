package importer

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

func newStore(t *testing.T) *store.Store {
	t.Helper()
	s := testkit.Must(store.Open(ctx, ":memory:")).At(t)
	t.Cleanup(func() { _ = s.Close() })
	return s
}

func header(kind store.Kind) []any {
	cols := fileimport.Columns(kind)
	out := make([]any, len(cols))
	for i, c := range cols {
		out[i] = c
	}
	return out
}

func otRow(name string) []any {
	r := make([]any, 15)
	r[fileimport.OTName], r[fileimport.OTStatus], r[fileimport.OTDate] = name, fileimport.Approved, 46204.0
	r[fileimport.OTStart], r[fileimport.OTEnd] = 0.75, 0.875
	return r
}

func TestAValidFileIsStoredAndKnownPeopleAreNotWarnedAbout(t *testing.T) {
	st := newStore(t)
	testkit.Must(st.CreateEmployee(ctx, store.Employee{Code: "BTR001", Name: "Đặng Thu Hoa", Salary: 1, OldCodes: []string{"OLD1"}})).At(t)
	svc := New(st)
	report := testkit.Must(svc.Import(ctx, store.KindOvertime, "ot.xls", "", [][]any{header(store.KindOvertime), otRow("ĐẶNG THU HOA")})).At(t)
	testkit.Eq(t, "problems", len(report.Errors)+len(report.Warnings), 0)
	rows := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)
	testkit.Eq(t, "stored", [2]int{len(rows), rows[0].Month}, [2]int{1, 202607})
}

func TestAFileWithErrorsIsNotStored(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	report := testkit.Must(svc.Import(ctx, store.KindOvertime, "ot.xls", "", [][]any{header(store.KindOvertime), otRow("")})).At(t)
	testkit.Eq(t, "errors", len(report.Errors), 1)
	testkit.Eq(t, "stored", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 0)
}

func TestImportReplacesThePreviousFileAndClearRemovesIt(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	for range 2 {
		testkit.Must(svc.Import(ctx, store.KindOvertime, "ot.xls", "", [][]any{header(store.KindOvertime), otRow("An")})).At(t)
	}
	testkit.Eq(t, "one copy", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 1)
	testkit.NoError(t, svc.Clear(ctx, store.KindOvertime))
	testkit.Eq(t, "cleared", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 0)
}

func TestACellThatCannotBeEncodedIsAnError(t *testing.T) {
	row := otRow("An")
	row[fileimport.OTName+6] = math.NaN()
	_, err := New(newStore(t)).Import(ctx, store.KindOvertime, "ot.xls", "", [][]any{header(store.KindOvertime), row})
	testkit.Fails(t, "encode", err)
}

type brokenStore struct{ Store }

var errBoom = errors.New("boom")

func (brokenStore) Employees(context.Context) ([]store.Employee, error) { return nil, errBoom }

func TestAFailureToReadThePeopleIsReturned(t *testing.T) {
	_, err := New(brokenStore{newStore(t)}).Import(ctx, store.KindOvertime, "ot.xls", "", nil)
	testkit.ErrIs(t, "employees", err, errBoom)
}

func TestAnOvertimeFileCreatesTheDepartmentsItNamesOnce(t *testing.T) {
	st := newStore(t)
	testkit.Must(st.CreateDepartment(ctx, store.Department{Key: "BTR", Name: "Phòng Bảo trì"})).At(t)
	rowIn := func(name, unit string) []any {
		r := otRow(name)
		r[fileimport.OTUnit] = unit
		return r
	}
	cells := [][]any{header(store.KindOvertime), rowIn("An", "BẢO TRÌ"), rowIn("Bình", "Kế toán"), rowIn("Chi", "Kế toán")}
	report := testkit.Must(New(st).Import(ctx, store.KindOvertime, "ot.xls", "", cells)).At(t)
	testkit.Eq(t, "created", len(report.Created), 1)
	testkit.Eq(t, "name", report.Created[0], "Kế toán")
	testkit.Eq(t, "departments", len(testkit.Must(st.Departments(ctx)).At(t)), 2)
	again := testkit.Must(New(st).Import(ctx, store.KindOvertime, "ot.xls", "", cells)).At(t)
	testkit.Eq(t, "nothing new", len(again.Created), 0)
}

type noDepartments struct{ Store }

func (noDepartments) Departments(context.Context) ([]store.Department, error) { return nil, errBoom }

func TestAFailureToAddTheDepartmentsIsReturned(t *testing.T) {
	r := otRow("An")
	r[fileimport.OTUnit] = "Kế toán"
	_, err := New(noDepartments{newStore(t)}).Import(ctx, store.KindOvertime, "ot.xls", "", [][]any{header(store.KindOvertime), r})
	testkit.ErrIs(t, "departments", err, errBoom)
}

func TestAFailureToStoreTheFileIsReturned(t *testing.T) {
	st := newStore(t)
	testkit.NoError(t, st.Close())
	_, err := New(failRead{st}).Import(ctx, store.KindOvertime, "ot.xls", "", [][]any{header(store.KindOvertime), otRow("An")})
	testkit.Fails(t, "replace", err)
}

type failRead struct{ Store }

func (failRead) Employees(context.Context) ([]store.Employee, error) { return nil, nil }

func otFile(rows ...[]any) [][]any { return append([][]any{header(store.KindOvertime)}, rows...) }

func rowAt(name string, end float64) []any {
	r := otRow(name)
	r[fileimport.OTEnd] = end
	return r
}

func TestImportsAddUpAndNeverChangeWhatIsStored(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	first := testkit.Must(svc.Import(ctx, store.KindOvertime, "jan.xls", "", otFile(rowAt("An", 0.8), rowAt("Bình", 0.8)))).At(t)
	testkit.Eq(t, "first", [3]int{first.Added, first.Existing, first.Conflicts}, [3]int{2, 0, 0})
	second := testkit.Must(svc.Import(ctx, store.KindOvertime, "jan2.xls", "", otFile(rowAt("An", 0.8), rowAt("Bình", 0.9), rowAt("Chi", 0.8)))).At(t)
	testkit.Eq(t, "second", [3]int{second.Added, second.Existing, second.Conflicts}, [3]int{1, 1, 1})
	rows := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)
	testkit.Eq(t, "three rows, the stored one untouched", [2]any{len(rows), strings.Contains(rows[1].Data, "0.9")}, [2]any{3, false})
	testkit.Eq(t, "the stored row carries the offer", strings.Contains(rows[1].Conflict, "0.9"), true)
	testkit.Eq(t, "file name", testkit.Must(st.FileInfo(ctx, store.KindOvertime)).At(t).Name, "jan2.xls")
}

func TestReplaceStoresTheFileInPlaceOfTheOldOnes(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "", otFile(rowAt("An", 0.8)))).At(t)
	r := testkit.Must(svc.Replace(ctx, store.KindOvertime, "b.xls", otFile(rowAt("Bình", 0.8), rowAt("Chi", 0.8)))).At(t)
	testkit.Eq(t, "added", r.Added, 2)
	testkit.Eq(t, "only the new file", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 2)
	bad := testkit.Must(svc.Replace(ctx, store.KindOvertime, "c.xls", otFile(otRow("")))).At(t)
	testkit.Eq(t, "refused", len(bad.Errors), 1)
	_, err := New(brokenStore{st}).Replace(ctx, store.KindOvertime, "c.xls", nil)
	testkit.ErrIs(t, "unreadable people", err, errBoom)
}

type failAt struct {
	Store
	rows, add, replace bool
}

func (f failAt) Rows(c context.Context, k store.Kind, m int) ([]store.Row, error) {
	if f.rows {
		return nil, errBoom
	}
	return f.Store.Rows(c, k, m)
}

func (f failAt) AddRows(c context.Context, k store.Kind, n, h string, r []store.Row, x map[int64]string) error {
	if f.add {
		return errBoom
	}
	return f.Store.AddRows(c, k, n, h, r, x)
}

func (f failAt) ReplaceFile(c context.Context, k store.Kind, n string, r []store.Row) error {
	if f.replace {
		return errBoom
	}
	return f.Store.ReplaceFile(c, k, n, r)
}

func TestEveryFailureOfAnImportIsReturned(t *testing.T) {
	file := otFile(rowAt("An", 0.8))
	_, err := New(failAt{Store: newStore(t), rows: true}).Import(ctx, store.KindOvertime, "a", "", file)
	testkit.ErrIs(t, "read stored rows", err, errBoom)
	_, err = New(failAt{Store: newStore(t), add: true}).Import(ctx, store.KindOvertime, "a", "", file)
	testkit.ErrIs(t, "add rows", err, errBoom)
	_, err = New(failAt{Store: newStore(t), replace: true}).Replace(ctx, store.KindOvertime, "a", file)
	testkit.ErrIs(t, "replace", err, errBoom)
	_, err = New(noDepartments{newStore(t)}).Replace(ctx, store.KindOvertime, "a", file)
	testkit.Fails(t, "departments", err)
	st := newStore(t)
	testkit.NoError(t, st.AddRows(ctx, store.KindOvertime, "x", "", []store.Row{{Month: 1, Data: "{"}}, nil))
	_, err = New(st).Import(ctx, store.KindOvertime, "a", "", file)
	testkit.Fails(t, "corrupt stored row", err)
}

func TestAConflictIsSettledByKeepingTheStoredRowOrTakingTheFileOne(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "", otFile(rowAt("An", 0.8), rowAt("Bình", 0.8)))).At(t)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "b.xls", "", otFile(rowAt("An", 0.9), rowAt("Bình", 0.9)))).At(t)
	rows := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)
	testkit.NoError(t, svc.Resolve(ctx, store.KindOvertime, rows[0].ID, false))
	testkit.NoError(t, svc.Resolve(ctx, store.KindOvertime, rows[1].ID, true))
	after := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)
	testkit.Eq(t, "kept", [2]any{after[0].Conflict, strings.Contains(after[0].Data, "0.9")}, [2]any{"", false})
	testkit.Eq(t, "taken", [3]any{after[1].Conflict, strings.Contains(after[1].Data, "0.9"), after[1].Month}, [3]any{"", true, 202607})
	testkit.Eq(t, "nothing to decide", directory.IsValidation(svc.Resolve(ctx, store.KindOvertime, rows[0].ID, true)), true)
	testkit.ErrIs(t, "missing", svc.Resolve(ctx, store.KindOvertime, 999, true), store.ErrNotFound)
}

func TestAResolveThatCannotBeRead(t *testing.T) {
	st := newStore(t)
	testkit.NoError(t, st.AddRows(ctx, store.KindOvertime, "x", "", []store.Row{{Month: 1, Data: "[1]"}}, nil))
	id := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID
	testkit.NoError(t, st.AddRows(ctx, store.KindOvertime, "y", "", nil, map[int64]string{id: "{"}))
	testkit.Fails(t, "bad offer", New(st).Resolve(ctx, store.KindOvertime, id, true))
}

func TestSelectedRowsAndTheLastImportCanBeRemoved(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	_, err := svc.UndoLast(ctx, store.KindOvertime)
	testkit.Eq(t, "nothing to undo", directory.IsValidation(err), true)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "", otFile(rowAt("An", 0.8)))).At(t)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "b.xls", "", otFile(rowAt("Bình", 0.8), rowAt("Chi", 0.8)))).At(t)
	n := testkit.Must(svc.UndoLast(ctx, store.KindOvertime)).At(t)
	testkit.Eq(t, "the latest import goes", [2]int{n, len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t))}, [2]int{2, 1})
	_, err = svc.DeleteRows(ctx, store.KindOvertime, nil)
	testkit.Eq(t, "nothing selected", directory.IsValidation(err), true)
	id := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID
	testkit.Eq(t, "selected", testkit.Must(svc.DeleteRows(ctx, store.KindOvertime, []int64{id})).At(t), 1)
	testkit.NoError(t, st.Close())
	_, err = svc.UndoLast(ctx, store.KindOvertime)
	testkit.Fails(t, "batches unreadable", err)
}

func TestARowCanBeEditedAndIsCheckedLikeAFileRow(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "", otFile(rowAt("An", 0.8)))).At(t)
	id := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID
	edited := rowAt("An", 0.9)
	edited[fileimport.OTDate] = 46235.0
	testkit.NoError(t, svc.EditRow(ctx, store.KindOvertime, id, edited))
	row := testkit.Must(st.Row(ctx, store.KindOvertime, id)).At(t)
	testkit.Eq(t, "stored", [2]any{strings.Contains(row.Data, "0.9"), row.Month}, [2]any{true, 202608})
	bad := rowAt("An", 0.9)
	bad[fileimport.OTStart] = "x"
	err := svc.EditRow(ctx, store.KindOvertime, id, bad)
	testkit.Eq(t, "refused in words", [2]any{directory.IsValidation(err), err.Error()}, [2]any{true, "giờ Bắt đầu không hợp lệ."})
	short := svc.EditRow(ctx, store.KindOvertime, id, []any{1})
	testkit.Eq(t, "wrong number of cells", directory.IsValidation(short), true)
	testkit.ErrIs(t, "missing", svc.EditRow(ctx, store.KindOvertime, 999, edited), store.ErrNotFound)
	testkit.ErrIs(t, "unreadable people", New(brokenStore{st}).EditRow(ctx, store.KindOvertime, id, edited), errBoom)
}

func TestEditingAnAttendanceRowKeepsItsDepartmentAndTolerantStoredRows(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	cols := len(fileimport.Columns(store.KindAttendance))
	cells := make([]any, cols)
	cells[fileimport.AttCode], cells[fileimport.AttDate] = "BTR001", 46204.0
	stored := append(append([]any{}, cells...), "BẢO TRÌ")
	data := testkit.Must(json.Marshal(stored)).At(t)
	testkit.NoError(t, st.AddRows(ctx, store.KindAttendance, "a", "", []store.Row{{Month: 202607, Data: string(data)}, {Month: 202607, Data: `["BTR002"]`}, {Month: 1, Data: "{"}}, nil))
	rows := testkit.Must(st.Rows(ctx, store.KindAttendance, 0)).At(t)
	edited := append([]any{}, cells...)
	edited[fileimport.AttIn], edited[fileimport.AttOut] = 0.3, 0.7
	testkit.NoError(t, svc.EditRow(ctx, store.KindAttendance, rows[0].ID, edited))
	got := testkit.Must(st.Row(ctx, store.KindAttendance, rows[0].ID)).At(t).Data
	testkit.Eq(t, "department kept", strings.HasSuffix(got, `"BẢO TRÌ"]`), true)
	edited[fileimport.AttCode] = "BTR002"
	testkit.NoError(t, svc.EditRow(ctx, store.KindAttendance, rows[1].ID, edited))
	testkit.Fails(t, "corrupt stored row", svc.EditRow(ctx, store.KindAttendance, rows[2].ID, edited))
	broken := New(failUpdate{st})
	testkit.ErrIs(t, "update fails", broken.EditRow(ctx, store.KindAttendance, rows[0].ID, edited), errBoom)
}

type failUpdate struct{ Store }

func (failUpdate) UpdateRow(context.Context, store.Kind, store.Row) error { return errBoom }

func TestAFileThatWasImportedBeforeIsNotImportedAgain(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	file := otFile(rowAt("An", 0.8))
	first := testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "abc", file)).At(t)
	testkit.Eq(t, "first", [2]any{first.Added, first.SameAs}, [2]any{1, ""})
	again := testkit.Must(svc.Import(ctx, store.KindOvertime, "copy.xls", "abc", file)).At(t)
	testkit.Eq(t, "same file", [3]any{again.SameAs, again.SameAt != "", again.Added}, [3]any{"a.xls", true, 0})
	testkit.Eq(t, "nothing was stored", len(testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)), 1)
	other := testkit.Must(svc.Import(ctx, store.KindOvertime, "b.xls", "def", file)).At(t)
	testkit.Eq(t, "another file is read", other.SameAs, "")
	_, err := svc.UndoLast(ctx, store.KindOvertime)
	testkit.NoError(t, err)
	back := testkit.Must(svc.Import(ctx, store.KindOvertime, "b.xls", "def", file)).At(t)
	testkit.Eq(t, "allowed again after the import was removed", back.SameAs, "")
	testkit.NoError(t, st.Close())
	_, err = svc.Import(ctx, store.KindOvertime, "c.xls", "zzz", file)
	testkit.Fails(t, "a failure to look is reported", err)
}

func TestTheLatestRemovalCanBeUndone(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	_, err := svc.Undelete(ctx, store.KindOvertime)
	testkit.Eq(t, "nothing to undo", directory.IsValidation(err), true)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "", otFile(rowAt("An", 0.8), rowAt("Bình", 0.8)))).At(t)
	ids := []int64{testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID}
	testkit.Eq(t, "removed", testkit.Must(svc.DeleteRows(ctx, store.KindOvertime, ids)).At(t), 1)
	_, err = svc.Undelete(ctx, store.KindAttendance)
	testkit.Eq(t, "only the kind that was removed", directory.IsValidation(err), true)
	testkit.Eq(t, "back", testkit.Must(svc.Undelete(ctx, store.KindOvertime)).At(t), 1)
	rows := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)
	testkit.Eq(t, "two rows again", len(rows), 2)
	batches := testkit.Must(st.Batches(ctx, store.KindOvertime)).At(t)
	testkit.Eq(t, "as a new import", batches[len(batches)-1].Name, "Khôi phục: a.xls")
	_, err = svc.Undelete(ctx, store.KindOvertime)
	testkit.Eq(t, "only one step", directory.IsValidation(err), true)
	testkit.Eq(t, "the last import goes", testkit.Must(svc.UndoLast(ctx, store.KindOvertime)).At(t), 1)
	testkit.Eq(t, "and comes back", testkit.Must(svc.Undelete(ctx, store.KindOvertime)).At(t), 1)
}

type noFileInfo struct{ Store }

func (noFileInfo) FileInfo(context.Context, store.Kind) (store.File, error) {
	return store.File{}, errBoom
}

func TestUndoingNeedsTheStoredRowsAndAWritableStore(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "", otFile(rowAt("An", 0.8)))).At(t)
	id := testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID
	_, err := New(failAt{Store: st, rows: true}).DeleteRows(ctx, store.KindOvertime, []int64{id})
	testkit.ErrIs(t, "rows unreadable", err, errBoom)
	_, err = New(failAt{Store: st, rows: true}).UndoLast(ctx, store.KindOvertime)
	testkit.ErrIs(t, "rows unreadable for the last import", err, errBoom)
	noName := New(noFileInfo{st})
	testkit.Eq(t, "a removal without the file name still works", testkit.Must(noName.DeleteRows(ctx, store.KindOvertime, []int64{id})).At(t), 1)
	back := testkit.Must(noName.Undelete(ctx, store.KindOvertime)).At(t)
	testkit.Eq(t, "restored", back, 1)
	again := New(failAt{Store: st, add: true})
	testkit.Must(again.DeleteRows(ctx, store.KindOvertime, []int64{testkit.Must(st.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID})).At(t)
	_, err = again.Undelete(ctx, store.KindOvertime)
	testkit.ErrIs(t, "cannot write back", err, errBoom)
}

func TestAnUndoWithNothingTakenOutIsRefused(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "", otFile(rowAt("An", 0.8)))).At(t)
	testkit.Eq(t, "no such row", testkit.Must(svc.DeleteRows(ctx, store.KindOvertime, []int64{999})).At(t), 0)
	_, err := svc.Undelete(ctx, store.KindOvertime)
	testkit.Eq(t, "nothing to put back", directory.IsValidation(err), true)
}

func TestAnyImportCanBeRemovedByItsId(t *testing.T) {
	st := newStore(t)
	svc := New(st)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "a.xls", "", otFile(rowAt("An", 0.8)))).At(t)
	testkit.Must(svc.Import(ctx, store.KindOvertime, "b.xls", "", otFile(rowAt("Bình", 0.8)))).At(t)
	batches := testkit.Must(st.Batches(ctx, store.KindOvertime)).At(t)
	testkit.Eq(t, "the older one", testkit.Must(svc.DeleteBatch(ctx, store.KindOvertime, batches[0].ID)).At(t), 1)
	testkit.Eq(t, "and it can be put back", testkit.Must(svc.Undelete(ctx, store.KindOvertime)).At(t), 1)
	testkit.Eq(t, "an id that is none", testkit.Must(svc.DeleteBatch(ctx, store.KindOvertime, 999)).At(t), 0)
	_, err := New(failAt{Store: st, rows: true}).DeleteBatch(ctx, store.KindOvertime, batches[1].ID)
	testkit.ErrIs(t, "rows unreadable", err, errBoom)
	testkit.NoError(t, st.Close())
	_, err = svc.DeleteBatch(ctx, store.KindOvertime, 1)
	testkit.Fails(t, "batches unreadable", err)
}
