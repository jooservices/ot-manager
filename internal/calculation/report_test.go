package calculation

import (
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

const jul, aug = 202607, 202608

// paidDay: An (salary 20,000,000, so 100,000 an hour) is approved 17:30-19:30 and was present 17:00-20:00.
func paidDay(t *testing.T) (*world, Report) {
	t.Helper()
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	w.load(store.KindOvertime, rowOf(jul, otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(17, 30), hm(19, 30), "")))
	w.load(store.KindAttendance, rowOf(jul, attCells("BTR001", wed1Jul, hm(17, 0), hm(20, 0))))
	return w, w.report(0)
}

func TestAPaidRegistrationIsCalculated(t *testing.T) {
	_, r := paidDay(t)
	d := r.Details[0]
	testkit.Eq(t, "minutes", d.Minutes, 120)
	testkit.Eq(t, "money", d.Money, int64(300_000))
	testkit.Eq(t, "window", d.Start+"-"+d.End+" "+d.PresentFrom+"-"+d.PresentTo, "17:30-19:30 17:00-20:00")
	testkit.Eq(t, "day", d.Day+" "+strings.Join(d.Types, ","), "2026-07-01 ordinary")
	testkit.Eq(t, "weekday", d.Weekday, 3)
	testkit.Eq(t, "segment", [3]any{len(d.Segments), d.Segments[0].Coef, d.Segments[0].Band}, [3]any{1, 1.5, 1})
}

func TestUnpaidPresenceAfterTheApprovedEndIsNoted(t *testing.T) {
	_, r := paidDay(t)
	testkit.Eq(t, "extra", r.Details[0].Extra, 30)
	testkit.Eq(t, "note", r.Details[0].Note, "Có mặt thêm 30 phút ngoài giờ duyệt, không tính")
}

func TestTheMonthSummaryAndTotals(t *testing.T) {
	_, r := paidDay(t)
	testkit.Eq(t, "month", [2]any{r.Month, len(r.Months)}, [2]any{jul, 1})
	testkit.Eq(t, "first day", r.FirstDay, "2026-07-01")
	s := r.Summary[0]
	testkit.Eq(t, "person", s.Code+" "+s.DeptName, "BTR001 Bảo trì")
	testkit.Eq(t, "figures", [4]any{s.Hourly, s.Count, s.Minutes, s.YearToDate}, [4]any{int64(100_000), 1, 120, 120})
	testkit.Eq(t, "kpi", r.KPI, KPI{Minutes: 120, Money: 300_000, Registered: 1})
}

func TestTheDefaultMonthIsTheLatestAndOthersCanBeAsked(t *testing.T) {
	w, _ := paidDay(t)
	w.load(store.KindOvertime,
		rowOf(jul, otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(17, 30), hm(19, 30), "")),
		rowOf(aug, otCells("Đặng Thu Hoa", fileimport.Approved, sat1Aug, hm(9, 0), hm(11, 0), "")))
	w.load(store.KindAttendance, rowOf(jul, attCells("BTR001", wed1Jul, hm(17, 0), hm(20, 0))), rowOf(aug, attCells("BTR001", sat1Aug, hm(9, 0), hm(11, 0))))
	latest, july := w.report(0), w.report(jul)
	testkit.Eq(t, "latest", latest.Month, aug)
	testkit.Eq(t, "july rows", len(july.Details), 1)
	testkit.Eq(t, "year to date in august", latest.Summary[0].YearToDate, 240)
	testkit.Eq(t, "year to date in july", july.Summary[0].YearToDate, 120)
	testkit.Eq(t, "saturday is a working day for this department", latest.Details[0].Types[0], DayOrdinary)
}

func TestRegistrationsThatAreNotPaidSayWhy(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	w.load(store.KindOvertime,
		rowOf(jul, otCells("Người Lạ", fileimport.Approved, wed1Jul, hm(18, 0), hm(19, 0), "")),
		rowOf(jul, otCells("Đặng Thu Hoa", "Chờ duyệt", thu2Jul, hm(18, 0), hm(19, 0), "")),
		rowOf(jul, otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(18, 0), hm(19, 0), "")),
		rowOf(jul, otCells("Đặng Thu Hoa", fileimport.Approved, sat4Jul, hm(18, 0), hm(19, 0), "")))
	w.load(store.KindAttendance, rowOf(jul, attCells("BTR001", sat4Jul, hm(7, 0), hm(9, 0))))
	notes := []string{}
	for _, d := range w.report(0).Details {
		notes = append(notes, d.Note)
	}
	testkit.Eq(t, "notes", strings.Join(notes, "|"), "Không tìm thấy nhân sự|Chưa duyệt|Không có chấm công|Không giao nhau")
	testkit.Eq(t, "unmatched", w.report(0).Quality.Unmatched, 1)
}

func TestLateRegistrationsAndMissingSalariesAreCounted(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 0)
	w.load(store.KindOvertime, rowOf(jul, otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(18, 0), hm(19, 0), thu2Jul+0.5)))
	w.load(store.KindAttendance, rowOf(jul, attCells("BTR001", wed1Jul, hm(17, 0), hm(20, 0))))
	q := w.report(0).Quality
	testkit.Eq(t, "quality", q, Quality{NoSalary: 1, Late: 1, Unregistered: 1})
}

func TestHoursOverTheDayCapAreTaxable(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	w.load(store.KindOvertime, rowOf(jul, otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(17, 30), hm(22, 30), "")))
	w.load(store.KindAttendance, rowOf(jul, attCells("BTR001", wed1Jul, hm(17, 0), hm(23, 0))))
	d := w.report(0).Details[0]
	testkit.Eq(t, "minutes and taxable", [3]int{d.Minutes, d.DayExcess, d.Taxable}, [3]int{300, 15, 15})
	testkit.Eq(t, "bands", [2]int{d.Segments[0].Band, d.Segments[1].Band}, [2]int{1, 2})
}

func TestTheDepartmentCapReplacesTheRuleForItsPeople(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	d := testkit.Must(w.st.Department(ctx, w.dept)).At(t)
	d.OrdinaryCap = 240
	testkit.NoError(t, w.st.UpdateDepartment(ctx, d))
	w.load(store.KindOvertime, rowOf(jul, otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(17, 30), hm(22, 30), "")))
	w.load(store.KindAttendance, rowOf(jul, attCells("BTR001", wed1Jul, hm(17, 0), hm(23, 0))))
	got := w.report(0).Details[0]
	testkit.Eq(t, "minutes and taxable", [3]int{got.Minutes, got.DayExcess, got.Taxable}, [3]int{300, 60, 60})
}

func TestEmptyDataGivesAnEmptyReport(t *testing.T) {
	r := newWorld(t).report(0)
	testkit.Eq(t, "month", [3]any{r.Month, r.FirstDay, len(r.Months)}, [3]any{0, "", 0})
	testkit.Eq(t, "lists are not null", [3]bool{r.Details != nil, r.Unregistered != nil, r.Months != nil}, [3]bool{true, true, true})
}

func TestUnusableStoredRowsAreSkipped(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	bad := otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(18, 0), hm(19, 0), "")
	bad[fileimport.OTDate] = "x"
	w.load(store.KindOvertime, rowOf(jul, bad))
	w.load(store.KindAttendance,
		rowOf(jul, attCells("XXX999", wed1Jul, hm(7, 0), hm(9, 0))),
		rowOf(jul, attCells("BTR001", "x", hm(7, 0), hm(9, 0))),
		rowOf(jul, attCells("BTR001", wed1Jul, 0, 0)))
	r := w.report(0)
	testkit.Eq(t, "rows", [2]int{len(r.Details), len(r.Unregistered)}, [2]int{0, 0})
}

func TestOnlyKeepsTheChosenPeopleAndTheirRegistrations(t *testing.T) {
	r := Report{
		Summary: []SummaryRow{{EmployeeID: 1}, {EmployeeID: 2}},
		Details: []DetailRow{{EmployeeID: 1}, {EmployeeID: 0}, {EmployeeID: 2}},
	}
	got := r.Only(map[int64]bool{1: true, 0: true})
	if len(got.Summary) != 1 || len(got.Details) != 2 || got.Summary[0].EmployeeID != 1 {
		t.Errorf("kept %+v", got)
	}
	if len(r.Summary) != 2 {
		t.Error("the report itself is not changed")
	}
}

// noClockWorld has one registration marked as worked without clocking and nothing clocked.
func noClockWorld(t *testing.T) (*world, int64) {
	t.Helper()
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	cells := append(otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(18, 0), hm(20, 0), ""), "x")
	w.load(store.KindOvertime, rowOf(jul, cells))
	rows := testkit.Must(w.st.Rows(ctx, store.KindOvertime, 0)).At(t)
	return w, rows[0].ID
}

func TestOvertimeWithoutClockingWaitsForApproval(t *testing.T) {
	w, _ := noClockWorld(t)
	r := w.report(0)
	d := r.Details[0]
	testkit.Eq(t, "nothing is paid yet", [3]int{d.Minutes, len(d.Unclocked), d.UnclockedMinutes}, [3]int{0, 1, 120})
	testkit.Eq(t, "the part", [3]string{d.Unclocked[0].Start, d.Unclocked[0].End, d.Note}, [3]string{"18:00", "20:00", "OT không chấm công: chờ duyệt"})
	testkit.Eq(t, "waiting, not in the figures", [3]int64{int64(r.Summary[0].Minutes), int64(r.Summary[0].PendingMinutes), r.Summary[0].PendingMoney}, [3]int64{0, 120, d.UnclockedMoney})
	testkit.Eq(t, "the money would be real", d.UnclockedMoney > 0, true)
	testkit.Eq(t, "nothing of it is clocked", d.UnclockedAll, true)
}

func TestAnApprovedPartWithoutClockingIsPaidAndTheRowSaysSo(t *testing.T) {
	w, id := noClockWorld(t)
	info := testkit.Must(w.svc().UnclockedOf(ctx, id)).At(t)
	testkit.Eq(t, "label", info.Label, "Đặng Thu Hoa, 01/07/2026, 18:00–20:00")
	testkit.NoError(t, w.st.PutApproval(ctx, store.Approval{RowID: id, Span: info.Span, At: "now"}))
	d := w.report(0).Details[0]
	testkit.Eq(t, "paid", [3]any{d.Minutes, d.UnclockedPaid, d.Note}, [3]any{120, true, "Gồm phần không chấm công đã duyệt"})
	again := testkit.Must(w.svc().UnclockedOf(ctx, id)).At(t)
	testkit.Eq(t, "still describes what it adds", [2]any{again.Approved, again.Minutes}, [2]any{true, 120})
}

func TestAnApprovalOfAnotherPartIsStale(t *testing.T) {
	w, id := noClockWorld(t)
	testkit.NoError(t, w.st.PutApproval(ctx, store.Approval{RowID: id, Span: "1-2", At: "now"}))
	d := w.report(0).Details[0]
	testkit.Eq(t, "not paid, and says why", [3]any{d.Minutes, d.UnclockedStale, d.Note}, [3]any{0, true, "Đã duyệt trước đây nhưng giờ đã đổi: cần duyệt lại"})
}

func TestOnlyAPartWithoutClockingCanBeApproved(t *testing.T) {
	w := newWorld(t)
	_, err := w.svc().UnclockedOf(ctx, 1)
	testkit.Fails(t, "no OT file", err)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	w.load(store.KindOvertime, rowOf(jul, otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(18, 0), hm(20, 0), "")))
	_, err = w.svc().UnclockedOf(ctx, testkit.Must(w.st.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID)
	testkit.Fails(t, "a registration that is not marked", err)
}

func TestAPartialClockingLeavesTheRestWaiting(t *testing.T) {
	w, id := noClockWorld(t)
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(19, 0)))
	d := w.report(0).Details[0]
	testkit.Eq(t, "the clocked hour is paid, the other waits", [3]int{d.Minutes, d.UnclockedMinutes, len(d.Unclocked)}, [3]int{60, 60, 1})
	testkit.Eq(t, "part of it is clocked", d.UnclockedAll, false)
	info := testkit.Must(w.svc().UnclockedOf(ctx, id)).At(t)
	testkit.NoError(t, w.st.PutApproval(ctx, store.Approval{RowID: id, Span: info.Span, At: "now"}))
	testkit.Eq(t, "approved: the whole registration", w.report(0).Details[0].Minutes, 120)
}

func TestTheCheckedRowIsFoundAmongOthersAndFullyClockedOnesCannotBeApproved(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	plain := otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(17, 0), hm(18, 0), "")
	marked := append(otCells("Đặng Thu Hoa", fileimport.Approved, thu2Jul, hm(18, 0), hm(20, 0), ""), "x")
	w.load(store.KindOvertime, rowOf(jul, plain), rowOf(jul, marked))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(18, 0)), present("BTR001", thu2Jul, hm(17, 0), hm(21, 0)))
	rows := testkit.Must(w.st.Rows(ctx, store.KindOvertime, 0)).At(t)
	_, err := w.svc().UnclockedOf(ctx, rows[1].ID)
	testkit.Fails(t, "fully clocked: nothing to approve", err)
	testkit.NoError(t, w.st.PutApproval(ctx, store.Approval{RowID: rows[0].ID, Span: "", At: "now"}))
	testkit.Eq(t, "an approval of a row that has no such part changes nothing", w.report(0).Details[1].Minutes, 120)
}

func TestAPersonWithPaidAndWaitingRowsKeepsBothFigures(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	paid := otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(17, 0), hm(19, 0), "")
	waiting := append(otCells("Đặng Thu Hoa", fileimport.Approved, thu2Jul, hm(17, 0), hm(18, 0), ""), "x")
	w.load(store.KindOvertime, rowOf(jul, paid), rowOf(jul, waiting))
	w.load(store.KindAttendance, present("BTR001", wed1Jul, hm(17, 0), hm(19, 0)))
	s := w.report(0).Summary[0]
	testkit.Eq(t, "paid and waiting", [2]int{s.Minutes, s.PendingMinutes}, [2]int{120, 60})
}

func TestTheDescriptionOfAPartFailsWhenTheDataCannotBeRead(t *testing.T) {
	w, id := noClockWorld(t)
	testkit.NoError(t, w.st.Close())
	_, err := w.svc().UnclockedOf(ctx, id)
	testkit.Fails(t, "closed store", err)
}

func TestAnExportCarriesOnlyWhatIsPaid(t *testing.T) {
	w := newWorld(t)
	w.hire("BTR001", "Đặng Thu Hoa", 20_000_000)
	waiting := append(otCells("Đặng Thu Hoa", fileimport.Approved, wed1Jul, hm(18, 0), hm(20, 0), ""), "x")
	partial := append(otCells("Đặng Thu Hoa", fileimport.Approved, thu2Jul, hm(18, 0), hm(20, 0), ""), "x")
	paid := otCells("Đặng Thu Hoa", fileimport.Approved, 46206.0, hm(18, 0), hm(19, 0), "")
	w.load(store.KindOvertime, rowOf(jul, waiting), rowOf(jul, partial), rowOf(jul, paid))
	w.load(store.KindAttendance, present("BTR001", thu2Jul, hm(18, 0), hm(19, 0)), present("BTR001", 46206.0, hm(18, 0), hm(19, 0)))
	all := w.report(0)
	testkit.Eq(t, "the screen shows all three", len(all.Details), 3)
	got := all.Approved().Details
	testkit.Eq(t, "the export drops the one that only waits", len(got), 2)
	testkit.Eq(t, "and shows no waiting part in the other", [3]any{got[0].Minutes, len(got[0].Unclocked), got[0].Note}, [3]any{60, 0, "Thực tế ít hơn giờ duyệt"})
}

func TestAnApprovedPartStaysInTheExport(t *testing.T) {
	r := Report{Details: []DetailRow{{Minutes: 120, Unclocked: []UnclockedPart{{Start: "18:00", End: "20:00", Minutes: 120}}, UnclockedPaid: true, Note: "Gồm phần không chấm công đã duyệt"}}}
	got := r.Approved().Details
	testkit.Eq(t, "kept as it is", [3]any{len(got), got[0].Minutes, got[0].Note}, [3]any{1, 120, "Gồm phần không chấm công đã duyệt"})
}
