package calculation

import (
	"testing"

	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

func approved(name string, day float64, from, to int) store.Row {
	return rowOf(jul, otCells(name, fileimport.Approved, day, from, to, ""))
}

func present(code string, day float64, from, to int) store.Row {
	return rowOf(jul, attCells(code, day, from, to))
}

func TestPresenceThatMatchesTheApprovedWindowIsEnough(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 30), hm(19, 30)))
	d := w.report(0).Details[0]
	testkit.Eq(t, "note", d.Note, "Đủ giờ duyệt")
	testkit.Eq(t, "extra", d.Extra, 0)
}

func TestLeavingBeforeTheApprovedEnd(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(17, 30), hm(20, 0)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(19, 0)))
	d := w.report(0).Details[0]
	testkit.Eq(t, "note", d.Note, "Thực tế ít hơn giờ duyệt")
	testkit.Eq(t, "extra", d.Extra, 0)
}

func TestAWindowEndingInNormalHoursHasNoExtra(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(6, 0), hm(7, 0)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(6, 0), hm(10, 0)))
	testkit.Eq(t, "extra", w.report(0).Details[0].Extra, 0)
}

func TestABreakBetweenApprovedWindowsIsNotExtra(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(17, 30), hm(19, 0)), approved("An", wed1Jul, hm(20, 0), hm(21, 0)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(21, 0)))
	testkit.Eq(t, "extra of the first", w.report(0).Details[0].Extra, 0)
}

func TestAFarAwayNextWindowDoesNotHideTheExtraTime(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(17, 30), hm(18, 0)), approved("An", wed1Jul, hm(22, 0), hm(23, 0)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(23, 0)))
	testkit.Eq(t, "extra of the first", w.report(0).Details[0].Extra, 240)
}

func TestPresenceWithoutARegistrationIsListed(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR002", "Bình", 20_000_000)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("Người Lạ", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance,
		present("BTR002", thu2Jul, hm(8, 0), hm(19, 30)),
		present("BTR001", thu2Jul, hm(8, 0), hm(19, 30)),
		present("BTR001", wed1Jul, hm(8, 0), hm(17, 0)),
		present("BTR001", sat4Jul, hm(8, 0), hm(13, 30)),
		present("BTR001", sun5Jul, hm(8, 0), hm(9, 30)))
	r := w.report(0)
	got := []string{}
	for _, u := range r.Unregistered {
		got = append(got, u.Day+" "+u.Code+" "+u.From+"-"+u.To)
	}
	want := []string{"2026-07-02 BTR001 08:00-19:30", "2026-07-02 BTR002 08:00-19:30", "2026-07-04 BTR001 08:00-13:30", "2026-07-05 BTR001 08:00-09:30"}
	testkit.Eq(t, "listed", len(got), len(want))
	for i := range want {
		testkit.Eq(t, "row", got[i], want[i])
	}
	testkit.Eq(t, "minutes", r.Unregistered[0].Minutes, 150)
	testkit.Eq(t, "quality", r.Quality.Unregistered, 4)
	testkit.Eq(t, "saturday after noon", r.Unregistered[2].Minutes, 90)
}

func TestARegistrationCoversTheTimeItself(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", thu2Jul, hm(17, 0), hm(19, 30)))
	w.load(store.KindAttendance, present("BTR001", thu2Jul, hm(8, 0), hm(19, 30)))
	testkit.Eq(t, "listed", len(w.report(0).Unregistered), 0)
}

func TestSeveralRecordsOfADayAreCombined(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(18, 30)), present("BTR001", wed1Jul, hm(18, 0), hm(20, 0)))
	d := w.report(0).Details[0]
	testkit.Eq(t, "presence", d.PresentFrom+"-"+d.PresentTo, "17:00-20:00")
}

func TestAHolidayHasNoNormalHours(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	testkit.NoError(t, w.st.SaveHoliday(ctx, store.Holiday{Day: "2026-07-02", Name: "Nghỉ", Src: "test"}))
	w.load(store.KindOvertime, approved("Người Lạ", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, present("BTR001", thu2Jul, hm(9, 0), hm(11, 0)))
	testkit.Eq(t, "minutes", w.report(0).Unregistered[0].Minutes, 120)
}

func TestFormerCodesAndFirstNameWin(t *testing.T) {
	w := newWorld(t)
	id := w.hire("BTR002", "An", 20_000_000)
	other := w.hire("BTR003", "an", 20_000_000)
	testkit.NoError(t, w.st.UpdateEmployee(ctx, store.Employee{ID: id, Code: "BTR002", Name: "An", DeptID: w.dept, Salary: 20_000_000, OldCodes: []string{"OLD001", ""}}))
	testkit.NoError(t, w.st.UpdateEmployee(ctx, store.Employee{ID: other, Code: "BTR003", Name: "an", DeptID: w.dept, Salary: 20_000_000, OldCodes: []string{"OLD001"}}))
	w.load(store.KindOvertime, approved("AN", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, present("OLD001", wed1Jul, hm(17, 0), hm(20, 0)))
	d := w.report(0).Details[0]
	testkit.Eq(t, "matched the first", [2]any{d.EmployeeID, d.Minutes}, [2]any{id, 120})
}

func TestAnOvernightRegistrationRunsIntoTheNextDay(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(22, 0), hm(2, 0)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(21, 0), hm(3, 0)))
	d := w.report(0).Details[0]
	testkit.Eq(t, "minutes", d.Minutes, 240)
	testkit.Eq(t, "days of the segments", [2]string{d.Segments[0].Day, d.Segments[1].Day}, [2]string{"2026-07-01", "2026-07-02"})
	testkit.Eq(t, "window", d.Start+"-"+d.End, "22:00-02:00")
}

func TestPresenceOfAnUnapprovedRegistrationIsNotShown(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, rowOf(jul, otCells("An", "Chờ duyệt", wed1Jul, hm(17, 30), hm(19, 30), "")))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(20, 0)))
	d := w.report(0).Details[0]
	testkit.Eq(t, "presence", d.PresentFrom+d.PresentTo, "")
}

func TestAManualHourlyRateIsASalary(t *testing.T) {
	w := newWorld(t)
	testkit.Must(w.st.CreateEmployee(ctx, store.Employee{Code: "BTR001", Name: "An", DeptID: w.dept, Hourly: 80_000})).At(t)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(20, 0)))
	testkit.Eq(t, "no salary", w.report(0).Quality.NoSalary, 0)
}

func TestTheYearlyTotalRestartsInJanuary(t *testing.T) {
	const dec30, jan4 = 46386.0, 46391.0
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime,
		rowOf(202612, otCells("An", fileimport.Approved, dec30, hm(17, 30), hm(19, 30), "")),
		rowOf(202701, otCells("An", fileimport.Approved, jan4, hm(17, 30), hm(19, 30), "")))
	w.load(store.KindAttendance, rowOf(202612, attCells("BTR001", dec30, hm(17, 0), hm(20, 0))), rowOf(202701, attCells("BTR001", jan4, hm(17, 0), hm(20, 0))))
	testkit.Eq(t, "december", w.report(202612).Summary[0].YearToDate, 120)
	testkit.Eq(t, "january", w.report(202701).Summary[0].YearToDate, 120)
}

func TestRowsWithoutAMonthAreNotListedAsMonths(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, rowOf(0, otCells("An", fileimport.Approved, wed1Jul, hm(17, 30), hm(19, 30), "")))
	w.load(store.KindAttendance, rowOf(0, attCells("BTR001", wed1Jul, hm(17, 0), hm(20, 0))))
	testkit.Eq(t, "months", len(w.report(0).Months), 0)
}

func TestAttendanceWithOnlyOneTimeIsKept(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	onlyIn := attCells("BTR001", thu2Jul, hm(18, 0), 0)
	onlyOut := attCells("BTR001", wed1Jul, 0, hm(19, 0))
	onlyIn[fileimport.AttOut], onlyOut[fileimport.AttIn] = "", ""
	w.load(store.KindOvertime, approved("Người Lạ", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, rowOf(jul, onlyIn), rowOf(jul, onlyOut))
	testkit.Eq(t, "kept as presence", len(w.report(0).Unregistered), 2)
}

func TestRegisteredOnTheDayIsNotLate(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, rowOf(jul, otCells("An", fileimport.Approved, wed1Jul, hm(17, 30), hm(19, 30), wed1Jul+0.4)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(7, 0), hm(7, 30)))
	testkit.Eq(t, "late", w.report(0).Quality.Late, 0)
}

func TestRowsWithoutTimesAreSkipped(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	noStart := otCells("An", fileimport.Approved, wed1Jul, hm(17, 30), hm(19, 30), "")
	noEnd := otCells("An", fileimport.Approved, wed1Jul, hm(17, 30), hm(19, 30), "")
	noStart[fileimport.OTStart], noEnd[fileimport.OTEnd] = "", ""
	w.load(store.KindOvertime, rowOf(jul, noStart), rowOf(jul, noEnd))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(7, 0), hm(7, 30)))
	testkit.Eq(t, "rows", len(w.report(0).Details), 0)
}

func TestUnregisteredPresenceIsOrderedByDayThenCode(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.hire("BTR002", "Bình", 20_000_000)
	w.load(store.KindOvertime, approved("Người Lạ", wed1Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, present("BTR001", thu2Jul, hm(18, 0), hm(20, 0)), present("BTR002", thu2Jul, hm(18, 0), hm(20, 0)))
	u := w.report(0).Unregistered
	testkit.Eq(t, "order", u[0].Code+" "+u[1].Code, "BTR001 BTR002")
}

func TestOnARestDayEveryUnpaidMinuteAfterTheEndCounts(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", sun5Jul, hm(9, 0), hm(10, 0)))
	w.load(store.KindAttendance, present("BTR001", sun5Jul, hm(9, 0), hm(11, 0)))
	d := w.report(0).Details[0]
	testkit.Eq(t, "extra and type", [2]any{d.Extra, d.Types[0]}, [2]any{60, DayRest})
}

func TestShortStoredRowsAreSkippedNotCrashed(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, rowOf(jul, []any{}), rowOf(jul, []any{1.0, "An"}))
	w.load(store.KindAttendance, rowOf(jul, []any{}))
	testkit.Eq(t, "rows", len(w.report(0).Details), 0)
}

func TestFullDateTimesCountOnlyTheirTimeOfDay(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	row := otCells("An", fileimport.Approved, wed1Jul, hm(17, 30), hm(19, 30), "")
	row[fileimport.OTStart] = wed1Jul + float64(hm(17, 30))/1440
	row[fileimport.OTEnd] = wed1Jul + float64(hm(19, 30))/1440
	w.load(store.KindOvertime, rowOf(jul, row))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(20, 0)))
	testkit.Eq(t, "minutes", w.report(0).Details[0].Minutes, 120)
}

func TestWithoutRegistrationsThereIsNothingToCalculate(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", wed1Jul, hm(17, 30), hm(19, 30)))
	onlyOT := w.report(0)
	testkit.Eq(t, "only the OT file: nothing is paid without attendance", [3]int{onlyOT.Month, len(onlyOT.Details), onlyOT.Details[0].Minutes}, [3]int{202607, 1, 0})
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(20, 0)))
	testkit.Eq(t, "both files", len(w.report(0).Summary), 1)
	testkit.NoError(t, w.st.DeleteFile(ctx, store.KindOvertime))
	testkit.Eq(t, "only the attendance file", w.report(0).Month, 0)
}

func TestTheFirstDayIsTheEarliestOfBothFiles(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "An", 20_000_000)
	w.load(store.KindOvertime, approved("An", thu2Jul, hm(17, 30), hm(19, 30)))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(20, 0)))
	testkit.Eq(t, "first day", w.report(0).FirstDay, "2026-07-01")
}
