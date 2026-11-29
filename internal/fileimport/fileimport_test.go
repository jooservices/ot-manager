package fileimport

import (
	"errors"
	"math"
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var dir = Directory{
	Names: map[string]bool{"dang thu hoa": true, "tran minh duy": true},
	Codes: map[string]bool{"BTR001": true},
}

func header(kind store.Kind) []any {
	cols := Columns(kind)
	out := make([]any, len(cols))
	for i, c := range cols {
		out[i] = c
	}
	return out
}

// otRow builds one row of the OT list: name, status, date, start, end, created.
func otRow(name, status string, date, start, end, created any) []any {
	r := make([]any, 14)
	r[OTName], r[OTStatus], r[OTDate], r[OTStart], r[OTEnd], r[OTCreated] = name, status, date, start, end, created
	return r
}

func good(name string, date float64) []any { return otRow(name, Approved, date, 0.75, 0.875, nil) }

func attRow(code string, date, in, out any) []any {
	r := make([]any, 54)
	r[AttCode], r[AttDate], r[AttIn], r[AttOut] = code, date, in, out
	return r
}

func overtime(rows ...[]any) Report {
	return Validate(store.KindOvertime, append([][]any{header(store.KindOvertime)}, rows...), dir)
}

func attendance(rows ...[]any) Report {
	return Validate(store.KindAttendance, append([][]any{header(store.KindAttendance)}, rows...), dir)
}

func contains(t *testing.T, got []string, want string) {
	t.Helper()
	for _, g := range got {
		if strings.Contains(g, want) {
			return
		}
	}
	t.Errorf("no message contains %q in %q", want, got)
}

func TestColumnCounts(t *testing.T) {
	testkit.Eq(t, "ot", len(Columns(store.KindOvertime)), 15)
	testkit.Eq(t, "ot required", len(Required(store.KindOvertime)), 14)
	testkit.Eq(t, "attendance optional", len(Optional(store.KindAttendance)), 0)
	testkit.Eq(t, "attendance", len(Columns(store.KindAttendance)), 54)
}

func TestAMissingColumnIsRefused(t *testing.T) {
	short := Validate(store.KindOvertime, [][]any{header(store.KindOvertime)[:13]}, dir)
	contains(t, short.Errors, "Thiếu 1 cột: Người Duyệt.")
	testkit.Eq(t, "no rows", len(short.Rows), 0)
}

func TestExtraColumnsAndAnyOrderAreAccepted(t *testing.T) {
	h := header(store.KindOvertime)[:14]
	h[1], h[2] = h[2], h[1] // "Trạng thái" before "Họ và Tên"
	h = append(h, "Cột lạ", "")
	row := make([]any, 16)
	row[1], row[2], row[OTDate], row[OTStart], row[OTEnd] = Approved, "Đặng Thu Hoa", 46204.0, 0.75, 0.875
	row[14] = "thừa"
	r := Validate(store.KindOvertime, [][]any{h, row}, dir)
	testkit.Eq(t, "errors", len(r.Errors), 0)
	contains(t, r.Warnings, "Bỏ qua 1 cột không dùng: Cột lạ.")
	testkit.Eq(t, "read by name", [2]any{r.Rows[0].Cells[OTName], r.Rows[0].Cells[OTStatus]}, [2]any{"Đặng Thu Hoa", Approved})
	testkit.Eq(t, "the extra column is not the optional one", r.Rows[0].Cells[OTNoClock], any(""))
}

func TestTheOptionalNoClockColumnIsKept(t *testing.T) {
	h := append(header(store.KindOvertime)[:14], "OT không chấm công")
	row := good("Đặng Thu Hoa", 46204.0)
	row = append(row, "x")
	r := Validate(store.KindOvertime, [][]any{h, row}, dir)
	testkit.Eq(t, "errors", len(r.Errors), 0)
	testkit.Eq(t, "ticked", Ticked(r.Rows[0].Cells[OTNoClock]), true)
	testkit.Eq(t, "cells", len(r.Rows[0].Cells), 15)
}

func TestTicked(t *testing.T) {
	for _, v := range []any{true, 1.0, " X ", "✓", "Có", "true", "1"} {
		testkit.Eq(t, "ticked", Ticked(v), true)
	}
	for _, v := range []any{false, 0.0, "", "không", nil, "no"} {
		testkit.Eq(t, "not ticked", Ticked(v), false)
	}
}

func TestAnAttendanceHeadingStaysWhereItIs(t *testing.T) {
	h := header(store.KindAttendance)
	r := Validate(store.KindAttendance, [][]any{h, {"Phòng Bảo trì"}, attRow("BTR001", 46204.0, 0.3, 0.7)}, dir)
	testkit.Eq(t, "errors", len(r.Errors), 0)
	testkit.Eq(t, "group", strings.Join(r.Groups, ","), "Phòng Bảo trì")
}

func TestEmptyFileHasNoHeader(t *testing.T) {
	r := Validate(store.KindAttendance, nil, dir)
	contains(t, r.Errors, "Thiếu 54 cột")
}

func TestLongListsAreCut(t *testing.T) {
	r := Validate(store.KindAttendance, [][]any{{"x"}}, dir)
	contains(t, r.Errors, "Thiếu 54 cột: Mã NV, Họ và Tên, Ngày, Thứ, Đăng ký, Ca, Ký hiệu, TG Đến, TG Về, Ghi chú ….")
}

func TestOvertimeValidRowsKeepTheirMonth(t *testing.T) {
	r := overtime(good("Đặng Thu Hoa", 46204.0), []any{}, good("Trần Minh Duy", 46235.0))
	testkit.Eq(t, "errors", len(r.Errors), 0)
	testkit.Eq(t, "warnings", len(r.Warnings), 0)
	testkit.Eq(t, "rows", len(r.Rows), 2)
	testkit.Eq(t, "month 1", r.Rows[0].Month, 202607)
	testkit.Eq(t, "month 2", r.Rows[1].Month, 202608)
	testkit.Eq(t, "cells", len(r.Rows[0].Cells), 15)
}

func TestOvertimeRowErrors(t *testing.T) {
	r := overtime(otRow("", Approved, "x", "x", -0.1, nil))
	for _, want := range []string{"Dòng 2: thiếu Họ và Tên.", "Dòng 2: Ngày đăng ký không hợp lệ.", "Dòng 2: giờ Bắt đầu không hợp lệ.", "Dòng 2: giờ Kết thúc không hợp lệ."} {
		contains(t, r.Errors, want)
	}
	testkit.Eq(t, "bad month", r.Rows[0].Month, 0)
}

func TestOvertimeWarnings(t *testing.T) {
	late := otRow("Đặng Thu Hoa", "Chờ duyệt", 46204.0, 0.75, 0.875, 46210.5)
	early := otRow("Người Lạ", Approved, 46204.0, 0.75, 0.875, 46204.2)
	r := overtime(late, early)
	testkit.Eq(t, "errors", len(r.Errors), 0)
	contains(t, r.Warnings, "Dòng 2: trạng thái “Chờ duyệt”, không phải Đã duyệt.")
	contains(t, r.Warnings, "1 tên không có trong Nhân sự: Người Lạ.")
	contains(t, r.Warnings, "1 đăng ký nộp sau ngày OT.")
}

func TestOvertimeOverlapsAreWarned(t *testing.T) {
	a := otRow("Đặng Thu Hoa", Approved, 46204.0, 0.75, 0.875, nil)
	b := otRow("ĐẶNG THU HOA", Approved, 46204.0, 0.8, 0.9, nil)
	overnight := otRow("Trần Minh Duy", Approved, 46204.0, 0.9, 0.1, nil)
	next := otRow("Trần Minh Duy", Approved, 46205.0, 0.05, 0.2, nil)
	r := overtime(b, a, overnight, next)
	contains(t, r.Warnings, "Dòng 2: đăng ký của ĐẶNG THU HOA trùng giờ với dòng 3 (")
	contains(t, r.Warnings, "Dòng 5: đăng ký của Trần Minh Duy trùng giờ với dòng 4 (")
	contains(t, r.Warnings, "(01/07/2026)")
}

func TestOvertimeWithoutRows(t *testing.T) {
	contains(t, overtime().Errors, "File không có dòng dữ liệu.")
	contains(t, overtime([]any{nil, ""}).Errors, "File không có dòng dữ liệu.")
}

func TestOvertimeRowWithMissingFieldsIsNotAnOverlapCandidate(t *testing.T) {
	r := overtime(otRow("Đặng Thu Hoa", Approved, nil, 0.75, 0.875, 46210.5))
	testkit.Eq(t, "warnings", len(r.Warnings), 0)
	contains(t, r.Errors, "Ngày đăng ký không hợp lệ.")
}

func TestAttendanceRowsAndGroups(t *testing.T) {
	rows := [][]any{
		{"BẢO TRÌ (Tổng số records: 2)"},
		attRow("BTR001", 46204.0, 0.33, 0.87),
		attRow("BTR001", 46205.0, "", ""),
		{"KHO VẬN"},
		attRow("KHO001", 46235.0, 0.3, 1.0),
		{nil, "chỉ có tên"},
	}
	r := attendance(rows...)
	testkit.Eq(t, "errors", len(r.Errors), 2)
	contains(t, r.Errors, "Dòng 7: thiếu Mã NV.")
	testkit.Eq(t, "groups", strings.Join(r.Groups, "|"), "BẢO TRÌ|KHO VẬN")
	testkit.Eq(t, "cells with the group", len(r.Rows[0].Cells), 55)
	testkit.Eq(t, "group name", r.Rows[0].Cells[AttGroup], any("BẢO TRÌ"))
	testkit.Eq(t, "month", r.Rows[2].Month, 202608)
	contains(t, r.Warnings, "1 Mã NV không có trong Nhân sự: KHO001.")
}

func TestAttendanceRowErrors(t *testing.T) {
	r := attendance(attRow("BTR001", "x", 1.5, "abc"))
	contains(t, r.Errors, "Dòng 2: Ngày không hợp lệ.")
	contains(t, r.Errors, "Dòng 2: TG Đến không phải giờ hợp lệ.")
	contains(t, r.Errors, "Dòng 2: TG Về không phải giờ hợp lệ.")
}

func TestAttendanceDuplicatesAreWarned(t *testing.T) {
	r := attendance(attRow("BTR001", 46204.0, 0.3, 0.8), attRow("BTR001", 46204.0, 0.3, 0.8))
	contains(t, r.Warnings, "Dòng 3: trùng Mã NV và ngày với dòng 2.")
}

func TestAttendanceWithoutRows(t *testing.T) {
	contains(t, attendance().Errors, "File không có dòng dữ liệu.")
	contains(t, attendance([]any{"BẢO TRÌ"}).Errors, "File không có dòng dữ liệu.")
}

func TestCellHelpers(t *testing.T) {
	testkit.Eq(t, "string", text("  a "), "a")
	testkit.Eq(t, "float", text(1.5), "1.5")
	testkit.Eq(t, "other", text(true), "")
	testkit.Eq(t, "nil", text(nil), "")
	_, ok := number(true)
	testkit.Eq(t, "not a number", ok, false)
	testkit.Eq(t, "short row", cell([]any{1.0}, 3), any(nil))
	testkit.Eq(t, "blank", blank(" "), false)
	testkit.Eq(t, "blank nil", blank(nil), true)
	testkit.Eq(t, "empty row", emptyRow([]any{nil, "", 0.0}), false)
}

func TestStoreRows(t *testing.T) {
	r := overtime(good("Đặng Thu Hoa", 46204.0))
	rows := testkit.Must(r.StoreRows()).At(t)
	testkit.Eq(t, "count and month", [2]int{len(rows), rows[0].Month}, [2]int{1, 202607})
	if !strings.HasPrefix(rows[0].Data, `["","Đặng Thu Hoa","Đã duyệt"`) {
		t.Errorf("data = %s", rows[0].Data)
	}
}

func TestStoreRowsReportsEncodingFailure(t *testing.T) {
	boom := errors.New("boom")
	old := marshal
	marshal = func(any) ([]byte, error) { return nil, boom }
	t.Cleanup(func() { marshal = old })
	_, err := overtime(good("Đặng Thu Hoa", 46204.0)).StoreRows()
	testkit.ErrIs(t, "encoding", err, boom)
}

func TestTrailingBlankHeaderCellsAreIgnored(t *testing.T) {
	h := append(header(store.KindOvertime), "", nil)
	r := Validate(store.KindOvertime, [][]any{h, good("Đặng Thu Hoa", 46204.0)}, dir)
	testkit.Eq(t, "errors", len(r.Errors), 0)
}

func TestAttendanceSkipsEmptyRows(t *testing.T) {
	r := attendance([]any{}, attRow("BTR001", 46204.0, 0.3, 0.8), []any{nil, ""})
	testkit.Eq(t, "rows", len(r.Rows), 1)
}

func TestSeparateRegistrationsDoNotOverlap(t *testing.T) {
	r := overtime(good("Đặng Thu Hoa", 46204.0), good("Đặng Thu Hoa", 46205.0))
	testkit.Eq(t, "warnings", len(r.Warnings), 0)
}

func TestRegistrationWithoutAnEndIsReportedOnce(t *testing.T) {
	r := overtime(otRow("Đặng Thu Hoa", Approved, 46204.0, 0.75, "x", nil), otRow("Đặng Thu Hoa", Approved, 46204.0, "y", 0.8, nil))
	testkit.Eq(t, "errors", len(r.Errors), 2)
	testkit.Eq(t, "warnings", len(r.Warnings), 0)
}

func TestAnUnknownNameIsListedOnce(t *testing.T) {
	r := overtime(good("Người Lạ", 46204.0), good("Người Lạ", 46206.0))
	contains(t, r.Warnings, "1 tên không có trong Nhân sự: Người Lạ.")
}

func TestTooOldDateIsRefused(t *testing.T) {
	contains(t, overtime(good("Đặng Thu Hoa", 100.0)).Errors, "Ngày đăng ký không hợp lệ.")
}

func TestNonFiniteNumbersAreNotNumbers(t *testing.T) {
	for _, v := range []float64{math.NaN(), math.Inf(1)} {
		_, ok := number(v)
		testkit.Eq(t, "finite", ok, false)
	}
}

func TestNegativeAttendanceTimeIsRefused(t *testing.T) {
	contains(t, attendance(attRow("BTR001", 46204.0, -0.5, 0.8)).Errors, "TG Đến không phải giờ hợp lệ.")
}

func TestStartAndEndMayBeFullDateTimes(t *testing.T) {
	r := overtime(otRow("Đặng Thu Hoa", Approved, 46204.0, 46204.75, 46204.875, nil))
	testkit.Eq(t, "errors", len(r.Errors), 0)
	testkit.Eq(t, "overlap check uses the time of day", len(overtime(otRow("A", Approved, 46204.0, 46204.75, 46204.875, nil), otRow("A", Approved, 46204.0, 0.8, 0.9, nil)).Warnings) > 0, true)
}

func TestOvertimeListsEachUnitOnceInFileOrder(t *testing.T) {
	a, b, c := good("An", 46204.0), good("Bình", 46204.0), good("Chi", 46204.0)
	a[OTUnit], b[OTUnit], c[OTUnit] = "Kế toán", "", "Kế toán"
	r := overtime(a, b, c)
	testkit.Eq(t, "units", strings.Join(r.Units, ","), "Kế toán")
}

func TestKeysNameTheRowAndNumberRepeatsOfTheSamePersonAndDay(t *testing.T) {
	a, b, c := good("Đặng Thu Hoa", 46204.0), good("ĐẶNG THU HOA", 46204.0), good("Đặng Thu Hoa", 46205.0)
	testkit.Eq(t, "overtime", strings.Join(Keys(store.KindOvertime, [][]any{a, b, c}), ";"), "dang thu hoa|46204|1;dang thu hoa|46204|2;dang thu hoa|46205|1")
	x, y := attRow("BTR001", 46204.0, 0.3, 0.7), attRow("BTR001", 46204.0, 0.3, 0.7)
	testkit.Eq(t, "attendance", strings.Join(Keys(store.KindAttendance, [][]any{x, y}), ";"), "BTR001|46204|1;BTR001|46204|2")
}

func TestMergeAddsNewRowsAndNeverChangesStoredOnes(t *testing.T) {
	kind := store.KindAttendance
	// the same person and day twice are two rows; the first is identical, the second differs, a third is new
	cells := [][]any{{"BTR001", "n", 46204.0, "a"}, {"BTR001", "n", 46204.0, "b"}, {"BTR002", "n", 46204.0, "c"}}
	incoming := []store.Row{{Data: `["BTR001","n",46204,"a"]`}, {Data: `["BTR001","n",46204,"b"]`}, {Data: `["BTR002","n",46204,"c"]`}}
	stored := []store.Row{{ID: 10, Data: `["BTR001","n",46204,"a"]`}, {ID: 11, Data: `["BTR001","n",46204,"x"]`}}
	got := testkit.Must(Merge(kind, stored, cells, incoming)).At(t)
	testkit.Eq(t, "counts", [3]int{len(got.Add), got.Same, len(got.Conflicts)}, [3]int{1, 1, 1})
	testkit.Eq(t, "conflict", got.Conflicts[11], `["BTR001","n",46204,"b"]`)
	testkit.Eq(t, "new", got.Add[0].Data, `["BTR002","n",46204,"c"]`)
	_, err := Merge(kind, []store.Row{{ID: 1, Data: "{"}}, nil, nil)
	testkit.Fails(t, "corrupt", err)
}

func TestAReportGivesItsCellsAndAStoredRowItsMonth(t *testing.T) {
	r := overtime(good("An", 46204.0))
	testkit.Eq(t, "cells", len(r.Cells()), 1)
	m := testkit.Must(MonthOf(store.KindOvertime, `["","An","",""," 46204"]`)).At(t)
	testkit.Eq(t, "text date is no date", m, 0)
	m = testkit.Must(MonthOf(store.KindOvertime, `["","An","","",46204]`)).At(t)
	testkit.Eq(t, "overtime", m, 202607)
	m = testkit.Must(MonthOf(store.KindAttendance, `["BTR001","An",46235]`)).At(t)
	testkit.Eq(t, "attendance", m, 202608)
	_, err := MonthOf(store.KindOvertime, "{")
	testkit.Fails(t, "bad json", err)
}

func TestRowsThatHoldNoRecordAreCounted(t *testing.T) {
	r := overtime(good("An", 46204.0), []any{}, good("Bình", 46204.0), []any{"", ""})
	testkit.Eq(t, "overtime", [2]int{len(r.Rows), r.Blank}, [2]int{2, 2})
	cells := [][]any{header(store.KindAttendance), {"BẢO TRÌ (Tổng số records: 2)"}, attRow("BTR001", 46204.0, 0.3, 0.7), {}, attRow("BTR002", 46204.0, 0.3, 0.7)}
	a := Validate(store.KindAttendance, cells, Directory{})
	testkit.Eq(t, "attendance", [2]int{len(a.Rows), a.Blank}, [2]int{2, 2})
}

func TestAnOvertimeRowWithOnlyItsFirstCellIsStillARow(t *testing.T) {
	r := Validate(store.KindOvertime, [][]any{header(store.KindOvertime), {1.0}}, dir)
	contains(t, r.Errors, "Dòng 2: thiếu Họ và Tên.")
}

func TestWhenAColumnIsRepeatedTheFirstOneIsUsed(t *testing.T) {
	h := append(header(store.KindOvertime), "Họ và Tên")
	row := append(good("Đặng Thu Hoa", 46204.0), "", "Người Lạ")
	r := Validate(store.KindOvertime, [][]any{h, row}, dir)
	testkit.Eq(t, "errors", len(r.Errors), 0)
	testkit.Eq(t, "name", r.Rows[0].Cells[OTName], any("Đặng Thu Hoa"))
}
