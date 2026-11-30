package journal

import (
	"context"
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

func open(t *testing.T) Store {
	t.Helper()
	st := testkit.Must(store.Open(ctx, ":memory:")).At(t)
	t.Cleanup(func() { _ = st.Close() })
	return New(st)
}

func closed(t *testing.T) Store {
	t.Helper()
	s := open(t)
	testkit.NoError(t, s.Close())
	return s
}

// last returns the newest entry and the number of entries.
func last(t *testing.T, s Store) (store.LogEntry, int) {
	t.Helper()
	all := testkit.Must(s.LogEntries(ctx, 100)).At(t)
	if len(all) == 0 {
		return store.LogEntry{}, 0
	}
	return all[0], len(all)
}

func TestPeopleAreLoggedWhenAddedChangedAndRemoved(t *testing.T) {
	s := open(t)
	d1 := testkit.Must(s.CreateDepartment(ctx, store.Department{Key: "BTR", Name: "Bảo trì"})).At(t)
	d2 := testkit.Must(s.CreateDepartment(ctx, store.Department{Key: "KTO", Name: "Kế toán"})).At(t)
	id := testkit.Must(s.CreateEmployee(ctx, store.Employee{Name: "An", DeptID: d1, Code: "BTR001", Salary: 100, OldCodes: []string{}})).At(t)
	e, _ := last(t, s)
	testkit.Eq(t, "create", [3]string{e.Action, e.Entity, e.Summary}, [3]string{Create, Employee, "Thêm nhân sự “An (BTR001)”."})
	testkit.Eq(t, "after only", strings.Contains(e.Detail, `"before":null`) && strings.Contains(e.Detail, `"name":"An"`), true)

	testkit.NoError(t, s.UpdateEmployee(ctx, store.Employee{ID: id, Name: "An B", DeptID: d2, Code: "KTO001", Salary: 200, OldCodes: []string{"BTR001"}}))
	e, _ = last(t, s)
	testkit.Eq(t, "update", e.Summary, "Sửa nhân sự “An B (KTO001)”: tên: An → An B; mã: BTR001 → KTO001; phòng: Bảo trì → Kế toán; lương: 100 → 200.")

	testkit.NoError(t, s.UpdateEmployee(ctx, store.Employee{ID: id, Name: "An B", DeptID: d2, Code: "KTO001", Salary: 200, OldCodes: []string{"BTR001"}}))
	e, _ = last(t, s)
	testkit.Eq(t, "nothing changed", e.Summary, "Sửa nhân sự “An B (KTO001)”: không có giá trị nào đổi.")

	testkit.NoError(t, s.DeleteEmployee(ctx, id))
	e, _ = last(t, s)
	testkit.Eq(t, "delete", [2]string{e.Action, e.Summary}, [2]string{Delete, "Xóa nhân sự “An B (KTO001)”."})
}

func TestAPersonWithoutACodeAndWithoutADepartmentIsNamedByName(t *testing.T) {
	s := open(t)
	id := testkit.Must(s.CreateEmployee(ctx, store.Employee{Name: "Bình", OldCodes: []string{}})).At(t)
	e, _ := last(t, s)
	testkit.Eq(t, "label", e.Summary, "Thêm nhân sự “Bình”.")
	testkit.NoError(t, s.UpdateEmployee(ctx, store.Employee{ID: id, Name: "Bình", Code: "BTA001", Hourly: 5, OldCodes: []string{}}))
	e, _ = last(t, s)
	testkit.Eq(t, "hourly", e.Summary, "Sửa nhân sự “Bình (BTA001)”: mã: (trống) → BTA001; lương giờ: 0 → 5.")
}

func TestDepartmentsAreLoggedWhenAddedChangedAndRemoved(t *testing.T) {
	s := open(t)
	id := testkit.Must(s.CreateDepartment(ctx, store.Department{Key: "BTR", Name: "Bảo trì", SunOff: true})).At(t)
	e, _ := last(t, s)
	testkit.Eq(t, "create", e.Summary, "Thêm phòng “Bảo trì” (key BTR).")
	testkit.NoError(t, s.UpdateDepartment(ctx, store.Department{ID: id, Key: "BTR", Name: "Bảo trì 2", SatOff: true}))
	e, _ = last(t, s)
	testkit.Eq(t, "update", e.Summary, "Sửa phòng “Bảo trì 2”: tên: Bảo trì → Bảo trì 2; nghỉ thứ Bảy: không → có; nghỉ Chủ nhật: có → không.")
	testkit.NoError(t, s.DeleteDepartment(ctx, id))
	e, _ = last(t, s)
	testkit.Eq(t, "delete", e.Summary, "Xóa phòng “Bảo trì 2”.")
}

func TestHolidaysAreLoggedWhenAddedRenamedAndRemoved(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.SaveHoliday(ctx, store.Holiday{Day: "2026-01-01", Name: "Tết Dương lịch"}))
	testkit.NoError(t, s.SaveHoliday(ctx, store.Holiday{Day: "2026-11-24", Name: "Văn hóa"}))
	e, _ := last(t, s)
	testkit.Eq(t, "create", [2]string{e.Action, e.Summary}, [2]string{Create, "Thêm ngày lễ 24/11/2026 “Văn hóa”."})
	testkit.NoError(t, s.SaveHoliday(ctx, store.Holiday{Day: "2026-11-24", Name: "Ngày Văn hóa"}))
	e, _ = last(t, s)
	testkit.Eq(t, "rename", [2]string{e.Action, e.Summary}, [2]string{Update, "Sửa ngày lễ 24/11/2026: tên: Văn hóa → Ngày Văn hóa."})
	testkit.NoError(t, s.DeleteHoliday(ctx, "2026-11-24"))
	e, _ = last(t, s)
	testkit.Eq(t, "delete", e.Summary, "Xóa ngày lễ 24/11/2026 “Ngày Văn hóa”.")
	testkit.NoError(t, s.SaveHoliday(ctx, store.Holiday{Day: "tet", Name: "Tết"}))
	e, _ = last(t, s)
	testkit.Eq(t, "odd day kept", e.Subject, "tet")
}

func TestOnlyTheRulesAreLoggedAmongTheSettings(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.PutSetting(ctx, "seed_fingerprint", "x"))
	_, n := last(t, s)
	testkit.Eq(t, "not logged", n, 0)
	testkit.NoError(t, s.PutSetting(ctx, "rules", `{"a":1}`))
	testkit.NoError(t, s.PutSetting(ctx, "rules", `{"a":2}`))
	e, n := last(t, s)
	testkit.Eq(t, "logged", [3]any{n, e.Entity, strings.Contains(e.Detail, `"before":"{\"a\":1}"`)}, [3]any{2, Rules, true})
}

func TestFilesAndTheWholeDataAreLogged(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.ReplaceFile(ctx, store.KindOvertime, "ot.xls", []store.Row{{Month: 202611, Data: "[]"}}))
	e, _ := last(t, s)
	testkit.Eq(t, "import", [3]string{e.Action, e.Entity, e.Summary}, [3]string{Import, "ot", "Nhập file Duyệt OT “ot.xls”, thay toàn bộ: 1 dòng."})
	testkit.NoError(t, s.ReplaceFile(ctx, store.KindAttendance, "bcc.xls", nil))
	e, _ = last(t, s)
	testkit.Eq(t, "attendance", e.Summary, "Nhập file Chấm công “bcc.xls”, thay toàn bộ: 0 dòng.")
	testkit.NoError(t, s.DeleteFile(ctx, store.KindOvertime))
	e, _ = last(t, s)
	testkit.Eq(t, "delete file", e.Summary, "Xóa file Duyệt OT “ot.xls”.")

	backup := testkit.Must(s.Backup(ctx)).At(t)
	e, _ = last(t, s)
	testkit.Eq(t, "backup", [2]any{e.Action, len(backup) > 0}, [2]any{Backup, true})
	testkit.NoError(t, s.Restore(ctx, backup))
	e, _ = last(t, s)
	testkit.Eq(t, "restore", e.Action, Restore)
	testkit.NoError(t, s.Reset(ctx))
	e, n := last(t, s)
	testkit.Eq(t, "reset keeps the log", [2]any{e.Action, n >= 5}, [2]any{Reset, true})
}

func TestNothingIsLoggedWhenTheChangeFails(t *testing.T) {
	s := closed(t)
	_, err := s.CreateEmployee(ctx, store.Employee{Name: "An"})
	testkit.Fails(t, "create employee", err)
	testkit.Fails(t, "update employee", s.UpdateEmployee(ctx, store.Employee{ID: 1, Name: "An"}))
	testkit.Fails(t, "delete employee", s.DeleteEmployee(ctx, 1))
	_, err = s.CreateDepartment(ctx, store.Department{Key: "BTR", Name: "x"})
	testkit.Fails(t, "create department", err)
	testkit.Fails(t, "update department", s.UpdateDepartment(ctx, store.Department{ID: 1}))
	testkit.Fails(t, "delete department", s.DeleteDepartment(ctx, 1))
	testkit.Fails(t, "save holiday", s.SaveHoliday(ctx, store.Holiday{Day: "2026-01-01"}))
	testkit.Fails(t, "delete holiday", s.DeleteHoliday(ctx, "2026-01-01"))
	testkit.Fails(t, "rules", s.PutSetting(ctx, "rules", "{}"))
	testkit.Fails(t, "replace file", s.ReplaceFile(ctx, store.KindOvertime, "x", nil))
	testkit.Fails(t, "delete file", s.DeleteFile(ctx, store.KindOvertime))
	testkit.Fails(t, "reset", s.Reset(ctx))
	_, err = s.Backup(ctx)
	testkit.Fails(t, "backup", err)
	testkit.Fails(t, "restore", s.Restore(ctx, []byte("x")))
}

func TestNoteWithoutDataHasNoDetail(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.Note(ctx, Seed, Data, "Dữ liệu", "Nạp dữ liệu mẫu.", nil, nil))
	e, _ := last(t, s)
	testkit.Eq(t, "detail", e.Detail, "")
}

func TestEachPartOfTheSampleDataIsOneEntry(t *testing.T) {
	s := open(t)
	seed := s.Seeded(func(context.Context, string) error { return nil })
	testkit.NoError(t, seed(ctx, "bcc"))
	e, n := last(t, s)
	testkit.Eq(t, "seed", [3]any{n, e.Action, e.Summary}, [3]any{1, Seed, "Nạp dữ liệu mẫu: Chấm công."})
	failing := s.Seeded(func(context.Context, string) error { return store.ErrNotFound })
	testkit.ErrIs(t, "failure", failing(ctx, "ot"), store.ErrNotFound)
	_, n = last(t, s)
	testkit.Eq(t, "a failed seed is not logged", n, 1)
}

func TestAnImportThatAddsRowsAndMarksConflictsIsOneEntry(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.AddRows(ctx, store.KindOvertime, "a.xls", "", []store.Row{{Month: 202611, Data: "[1]"}}, nil))
	e, _ := last(t, s)
	testkit.Eq(t, "plain", [2]string{e.Action, e.Summary}, [2]string{Import, "Nhập file Duyệt OT “a.xls”: 1 dòng mới."})
	id := testkit.Must(s.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID
	testkit.NoError(t, s.AddRows(ctx, store.KindOvertime, "b.xls", "", nil, map[int64]string{id: "[2]"}))
	e, _ = last(t, s)
	testkit.Eq(t, "with conflicts", e.Summary, "Nhập file Duyệt OT “b.xls”: 0 dòng mới, 1 dòng khác dữ liệu đã có (giữ nguyên, đã đánh dấu).")
}

func TestSettlingAConflictIsLogged(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.AddRows(ctx, store.KindAttendance, "a.xls", "", []store.Row{{Month: 202611, Data: "[1]"}}, nil))
	id := testkit.Must(s.Rows(ctx, store.KindAttendance, 0)).At(t)[0].ID
	testkit.NoError(t, s.AddRows(ctx, store.KindAttendance, "b.xls", "", nil, map[int64]string{id: "[2]"}))
	testkit.NoError(t, s.UpdateRow(ctx, store.KindAttendance, store.Row{ID: id, Month: 202611, Data: "[2]"}))
	e, _ := last(t, s)
	testkit.Eq(t, "taken", [2]any{e.Entity, strings.Contains(e.Detail, `"before":"[1]"`)}, [2]any{"bcc", true})
	testkit.NoError(t, s.AddRows(ctx, store.KindAttendance, "c.xls", "", nil, map[int64]string{id: "[3]"}))
	testkit.NoError(t, s.ClearConflict(ctx, store.KindAttendance, id))
	e, _ = last(t, s)
	testkit.Eq(t, "kept", e.Summary, "Giữ nguyên dòng 1 của Chấm công, bỏ dòng trong file.")
}

func TestNothingIsLoggedWhenSettlingFails(t *testing.T) {
	s := closed(t)
	testkit.Fails(t, "add", s.AddRows(ctx, store.KindOvertime, "x", "", nil, nil))
	testkit.Fails(t, "update", s.UpdateRow(ctx, store.KindOvertime, store.Row{ID: 1}))
	testkit.Fails(t, "keep", s.ClearConflict(ctx, store.KindOvertime, 1))
}

func TestRemovingRowsAndImportsIsLogged(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.AddRows(ctx, store.KindOvertime, "a.xls", "", []store.Row{{Month: 1, Data: "[1]"}}, nil))
	testkit.NoError(t, s.AddRows(ctx, store.KindOvertime, "b.xls", "", []store.Row{{Month: 1, Data: "[2]"}, {Month: 1, Data: "[3]"}}, nil))
	batches := testkit.Must(s.Batches(ctx, store.KindOvertime)).At(t)
	n := testkit.Must(s.DeleteBatch(ctx, store.KindOvertime, batches[1].ID)).At(t)
	e, _ := last(t, s)
	testkit.Eq(t, "batch", [2]any{n, e.Summary}, [2]any{2, "Xóa lần nhập file “b.xls” khỏi Duyệt OT: 2 dòng."})
	id := testkit.Must(s.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID
	n = testkit.Must(s.DeleteRows(ctx, store.KindOvertime, []int64{id})).At(t)
	e, _ = last(t, s)
	testkit.Eq(t, "rows", [2]any{n, e.Summary}, [2]any{1, "Xóa 1 dòng đã chọn của Duyệt OT."})
	_, err := s.DeleteBatch(ctx, store.KindOvertime, 999)
	testkit.NoError(t, err)
	e, _ = last(t, s)
	testkit.Eq(t, "unknown batch", e.Subject, "")
	c := closed(t)
	_, err = c.DeleteRows(ctx, store.KindOvertime, []int64{1})
	testkit.Fails(t, "rows", err)
	_, err = c.DeleteBatch(ctx, store.KindOvertime, 1)
	testkit.Fails(t, "batch", err)
}

func TestAnImportThatAddsNothingSaysSo(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.AddRows(ctx, store.KindAttendance, "a.xls", "", nil, nil))
	e, _ := last(t, s)
	testkit.Eq(t, "nothing new", e.Summary, "Nhập file Chấm công “a.xls”: mọi dòng đã có, không thêm dòng nào.")
}

func TestApprovalsAndTheirWithdrawalAreLogged(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.Approve(ctx, store.Approval{RowID: 4, Span: "1-2", At: "t"}, "Duyệt OT không chấm công: An."))
	e, n := last(t, s)
	testkit.Eq(t, "approved", [3]any{e.Action, e.Entity, n}, [3]any{Approve, Approval, 1})
	testkit.Eq(t, "recorded", len(testkit.Must(s.Approvals(ctx)).At(t)), 1)
	testkit.NoError(t, s.Withdraw(ctx, 4, "Bỏ duyệt OT không chấm công: An."))
	e, n = last(t, s)
	testkit.Eq(t, "withdrawn", [3]any{e.Action, e.Summary, n}, [3]any{Withdraw, "Bỏ duyệt OT không chấm công: An.", 2})
	testkit.Eq(t, "gone", len(testkit.Must(s.Approvals(ctx)).At(t)), 0)
	c := closed(t)
	testkit.Fails(t, "approve on a closed store", c.Approve(ctx, store.Approval{RowID: 1}, "x"))
	testkit.Fails(t, "withdraw on a closed store", c.Withdraw(ctx, 1, "x"))
}

func TestSwitchingTheQuestionsOffAndOnIsLoggedAndOtherSettingsAreNot(t *testing.T) {
	s := open(t)
	testkit.NoError(t, s.PutSetting(ctx, "other", "x"))
	_, n := last(t, s)
	testkit.Eq(t, "a bookkeeping setting is not logged", n, 0)
	testkit.NoError(t, s.PutSetting(ctx, "quiz", "off"))
	e, _ := last(t, s)
	testkit.Eq(t, "off", e.Summary, "Đổi câu hỏi định kỳ: tắt.")
	testkit.NoError(t, s.PutSetting(ctx, "quiz", "on"))
	e, n = last(t, s)
	testkit.Eq(t, "on", [2]any{e.Summary, n}, [2]any{"Đổi câu hỏi định kỳ: bật.", 2})
}
