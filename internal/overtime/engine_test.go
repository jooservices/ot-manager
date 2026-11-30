package overtime

import "testing"

// segView is the comparable, exported part of a Segment.
type segView struct {
	Band                      Band
	Type                      DayType
	Coef                      float64
	Minutes, DayExcess, Taxed int
	Money, TaxMoney           int64
}

func viewOf(s Segment) segView {
	return segView{s.Band, s.Type, s.Coef, s.Minutes, s.DayExcess, s.Taxable, s.Money, s.TaxMoney}
}

// regView is the comparable totals of a RegResult.
type regView struct {
	Minutes, DayExcess, MonthExcess, YearExcess, Taxable int
	Money, TaxMoney                                      int64
}

func totalsOf(r RegResult) regView {
	return regView{r.Minutes, r.DayExcess, r.MonthExcess, r.YearExcess, r.Taxable, r.Money, r.TaxMoney}
}

func expect[T comparable](t *testing.T, name string, got, want T) {
	t.Helper()
	if got != want {
		t.Errorf("%s: got %+v, want %+v", name, got, want)
	}
}

func calc(t *testing.T, s scenario) []RegResult {
	t.Helper()
	return Calculate(s.input(t)).Registrations
}

// fourHours is the default rules with the 4 hour ordinary-day cap the scenarios below were written for.
func fourHours() Rules {
	r := DefaultRules()
	r.DayCap[Ordinary] = 4 * 60
	return r
}

func defaults(rate float64) scenario { return scenario{rules: fourHours(), workers: worker(rate)} }

func TestStatuses(t *testing.T) {
	s := defaults(6000)
	s.regs = []Registration{
		{ID: 1, WorkerID: 9, Start: at(t, "2026-11-04T17:00"), End: at(t, "2026-11-04T19:00"), Approved: true},
		{ID: 2, WorkerID: 1, Start: at(t, "2026-11-04T17:00"), End: at(t, "2026-11-04T19:00"), Approved: false},
		approved(t, 3, "2026-11-05T17:00", "2026-11-05T19:00"),
		approved(t, 4, "2026-11-06T17:00", "2026-11-06T19:00"),
		approved(t, 5, "2026-11-09T17:00", "2026-11-09T19:00"),
	}
	s.att = []Attendance{
		present(t, "2026-11-04T08:00", "2026-11-04T19:00"),
		present(t, "2026-11-06T08:00", "2026-11-06T16:00"),
		present(t, "2026-11-09T08:00", "2026-11-09T19:00"),
	}
	want := []Status{UnknownWorker, NotApproved, NoAttendance, NoOverlap, Paid}
	got := calc(t, s)
	for i, w := range want {
		if got[i].Status != w {
			t.Errorf("registration %d: %v, want %v", got[i].RegistrationID, got[i].Status, w)
		}
	}
	expect(t, "paid and unpaid minutes", [2]int{got[4].Minutes, got[0].Minutes}, [2]int{120, 0})
}

func TestOnlyPresentTimeInsideApprovedWindowIsPaid(t *testing.T) {
	s := defaults(6000)
	s.regs = []Registration{approved(t, 1, "2026-11-04T17:00", "2026-11-04T21:00")}
	s.att = []Attendance{present(t, "2026-11-04T08:00", "2026-11-04T19:00"), present(t, "2026-11-04T18:00", "2026-11-04T20:30")}
	r := calc(t, s)[0]
	expect(t, "paid window", r.Paid, Window{at(t, "2026-11-04T17:00"), at(t, "2026-11-04T20:30")})
	expect(t, "minutes", r.Minutes, 210)
}

func TestOrdinaryDayDaytimeAndNight(t *testing.T) {
	s := defaults(6000) // 100 per minute
	s.regs = []Registration{approved(t, 1, "2026-11-04T17:00", "2026-11-05T00:00")}
	s.att = []Attendance{present(t, "2026-11-04T08:00", "2026-11-05T00:00")}
	r := calc(t, s)[0]
	expect(t, "segments", len(r.Segments), 2)
	expect(t, "daytime", viewOf(r.Segments[0]), segView{Daytime, Ordinary, 1.5, 300, 60, 60, 45000, 9000})
	expect(t, "night", viewOf(r.Segments[1]), segView{Night, Ordinary, 2.1, 120, 120, 120, 25200, 25200})
	expect(t, "registration", totalsOf(r), regView{Minutes: 420, DayExcess: 180, Taxable: 180, Money: 70200, TaxMoney: 34200})
}

func TestOvernightWithoutDaytimeOvertimeAndEarlyBand(t *testing.T) {
	s := defaults(6000)
	s.regs = []Registration{approved(t, 1, "2026-11-05T23:00", "2026-11-06T06:00"), approved(t, 2, "2026-11-09T05:00", "2026-11-09T08:00")}
	s.att = []Attendance{present(t, "2026-11-05T23:00", "2026-11-06T06:00"), present(t, "2026-11-09T05:00", "2026-11-09T17:00")}
	got := calc(t, s)
	expect(t, "night segments", len(got[0].Segments), 2)
	expect(t, "late night", viewOf(got[0].Segments[0]), segView{Night, Ordinary, 2, 60, 0, 0, 12000, 0})
	expect(t, "next day early", viewOf(got[0].Segments[1]), segView{Early, Ordinary, 2, 360, 120, 120, 72000, 24000})
	expect(t, "early then daytime", []Band{got[1].Segments[0].Band, got[1].Segments[1].Band}[0], Early)
	expect(t, "early money", got[1].Money, int64(60*200+120*150))
}

func TestRestDayAndHoliday(t *testing.T) {
	s := defaults(6000)
	s.holidays = []string{"2026-11-24"}
	s.regs = []Registration{
		approved(t, 1, "2026-11-08T08:00", "2026-11-08T20:00"), // Sunday, exactly the 12h cap
		approved(t, 2, "2026-11-08T20:00", "2026-11-08T21:00"), // one hour over the cap
		approved(t, 3, "2026-11-08T22:00", "2026-11-08T23:00"), // rest-day night
		approved(t, 4, "2026-11-24T08:00", "2026-11-24T10:00"), // holiday
	}
	s.att = []Attendance{present(t, "2026-11-08T08:00", "2026-11-08T23:00"), present(t, "2026-11-24T08:00", "2026-11-24T10:00")}
	got := calc(t, s)
	expect(t, "rest day at the cap", totalsOf(got[0]), regView{Minutes: 720, Money: 720 * 200})
	expect(t, "over the cap", totalsOf(got[1]), regView{Minutes: 60, DayExcess: 60, Taxable: 60, Money: 12000, TaxMoney: 12000})
	expect(t, "rest-day night", viewOf(got[2].Segments[0]), segView{Night, RestDay, 2.7, 60, 60, 60, 16200, 16200})
	expect(t, "holiday", viewOf(got[3].Segments[0]), segView{Daytime, Holiday, 3, 120, 0, 0, 36000, 0})
}

func capScenario(t *testing.T, dayCap, monthCap, yearCap int, windows ...string) []RegResult {
	t.Helper()
	s := defaults(6000)
	s.rules.DayCap = [dayTypes]int{dayCap, dayCap, dayCap}
	s.rules.MonthCap, s.rules.YearCap = monthCap, yearCap
	for i := 0; i+1 < len(windows); i += 2 {
		s.regs = append(s.regs, approved(t, i/2+1, windows[i], windows[i+1]))
		s.att = append(s.att, present(t, windows[i], windows[i+1]))
	}
	return calc(t, s)
}

func TestCapsAreExceededOnlyAboveTheLimit(t *testing.T) {
	exact := capScenario(t, 100, 100, 100, "2026-11-04T17:00", "2026-11-04T18:40")
	expect(t, "exactly at every cap", exact[0].Taxable, 0)
	month := capScenario(t, 720, 120, 10000, "2026-11-04T17:00", "2026-11-04T18:40", "2026-11-05T17:00", "2026-11-05T18:40")
	expect(t, "month first", totalsOf(month[0]).MonthExcess, 0)
	expect(t, "month second", [2]int{month[1].MonthExcess, month[1].Taxable}, [2]int{80, 80})
	year := capScenario(t, 720, 10000, 150, "2026-11-04T17:00", "2026-11-04T18:40", "2026-11-05T17:00", "2026-11-05T18:40")
	expect(t, "year", [2]int{year[0].YearExcess, year[1].YearExcess}, [2]int{0, 50})
}

func TestMonthEndRegistrationBelongsToItsStartMonthButCapsUseEachMinuteMonth(t *testing.T) {
	r := capScenario(t, 720, 90, 10000, "2026-11-30T23:00", "2026-12-01T01:00")[0]
	expect(t, "month, month excess, segments", [3]int{r.Month, r.MonthExcess, len(r.Segments)}, [3]int{202611, 0, 2})
}

func TestMoneyIsRoundedPerSegmentAndTaxMoneySeparately(t *testing.T) {
	s := defaults(60) // 1 per minute
	s.rules.DayCap = [dayTypes]int{1, 1, 1}
	s.regs = []Registration{approved(t, 1, "2026-11-04T17:00", "2026-11-04T17:02")}
	s.att = []Attendance{present(t, "2026-11-04T08:00", "2026-11-04T19:00")}
	// raw 1.5 + 1.5 = 3.0 -> 3; taxable raw 1.5 -> 2 (half rounds away from zero)
	expect(t, "money, tax money, taxable", [3]int64{calc(t, s)[0].Money, calc(t, s)[0].TaxMoney, int64(calc(t, s)[0].Taxable)}, [3]int64{3, 2, 1})
}

func TestTheDailyCapOfOrdinaryDaysFollowsTheDepartment(t *testing.T) {
	run := func(cap int) RegResult {
		s := scenario{rules: DefaultRules(), workers: []Worker{{ID: 1, SunOff: true, Rate: 6000, OrdinaryCap: cap}}}
		s.regs = []Registration{approved(t, 1, "2026-11-04T17:00", "2026-11-04T22:00")}
		s.att = []Attendance{present(t, "2026-11-04T08:00", "2026-11-04T22:00")}
		return calc(t, s)[0]
	}
	expect(t, "other departments: 4.75 hours", [2]int{run(0).Minutes, run(0).Taxable}, [2]int{300, 15})
	expect(t, "maintenance: 4 hours", [2]int{run(240).Minutes, run(240).Taxable}, [2]int{300, 60})
}

func TestAnHourRegisteredTwiceIsPaidOnce(t *testing.T) {
	s := defaults(6000)
	s.regs = []Registration{
		approved(t, 1, "2026-11-04T17:00", "2026-11-04T19:00"),
		approved(t, 2, "2026-11-04T18:00", "2026-11-04T20:00"),
	}
	s.att = []Attendance{present(t, "2026-11-04T08:00", "2026-11-04T21:00")}
	got := calc(t, s)
	expect(t, "minutes of each registration", [2]int{got[0].Minutes, got[1].Minutes}, [2]int{120, 60})
}

func noClock(t *testing.T, approved bool) scenario {
	t.Helper()
	s := defaults(6000)
	reg := approved1(t)
	reg.NoClock, reg.NoClockApproved = true, approved
	s.regs = []Registration{reg}
	return s
}

func approved1(t *testing.T) Registration {
	return approved(t, 1, "2026-11-04T17:00", "2026-11-04T19:00")
}

func TestOvertimeWithoutClockingWaitsForApprovalAndOnlyReportsMeanwhile(t *testing.T) {
	s := noClock(t, false)
	got := calc(t, s)[0]
	expect(t, "nothing is paid", [3]any{got.Status, got.Minutes, got.Money}, [3]any{NoAttendance, 0, int64(0)})
	expect(t, "what it would add", [3]int{got.UnclockedMinutes, len(got.Unclocked), int(got.UnclockedMoney)}, [3]int{120, 1, 120 * 100 * 1.5 / 1})
	s.regs[0].NoClockApproved = true
	got = calc(t, s)[0]
	expect(t, "approved: paid in full", [3]any{got.Status, got.Minutes, got.UnclockedPaid}, [3]any{Paid, 120, true})
	expect(t, "once approved it is still reported, as what it adds", [2]int{got.UnclockedMinutes, int(got.UnclockedMoney)}, [2]int{120, 18000})
}

func TestOnlyTheUnclockedPartOfARegistrationIsPendingOrApproved(t *testing.T) {
	s := noClock(t, false)
	s.att = []Attendance{present(t, "2026-11-04T08:00", "2026-11-04T17:30")}
	got := calc(t, s)[0]
	expect(t, "the clocked part is paid, the rest waits", [3]int{got.Minutes, got.UnclockedMinutes, len(got.Unclocked)}, [3]int{30, 90, 1})
	s.regs[0].NoClockApproved = true
	got = calc(t, s)[0]
	expect(t, "approved: the whole registration", [2]int{got.Minutes, int(got.Paid.Minutes())}, [2]int{120, 120})
	s.att = []Attendance{present(t, "2026-11-04T17:30", "2026-11-04T18:30")}
	got = calc(t, s)[0]
	expect(t, "head and tail both approved", [2]int{got.Minutes, len(got.Unclocked)}, [2]int{120, 2})
	s.regs[0].NoClockApproved = false
	got = calc(t, s)[0]
	expect(t, "head and tail pending", [3]int{got.Minutes, got.UnclockedMinutes, len(got.Unclocked)}, [3]int{60, 60, 2})
}

func TestAnUnapprovedUnclockedPartCountsAgainstTheCapsOnlyWhenApproved(t *testing.T) {
	s := defaults(6000)
	first := approved(t, 1, "2026-11-04T17:00", "2026-11-04T21:00")
	second := approved(t, 2, "2026-11-04T21:00", "2026-11-04T22:00")
	second.NoClock = true
	s.regs = []Registration{first, second}
	s.att = []Attendance{present(t, "2026-11-04T08:00", "2026-11-04T21:00")}
	got := calc(t, s)
	expect(t, "the first four hours are within the cap", [2]int{got[0].Minutes, got[0].Taxable}, [2]int{240, 0})
	expect(t, "the unapproved hour would be over the cap", [2]int{got[1].UnclockedMinutes, got[1].UnclockedTaxable}, [2]int{60, 60})
	s.regs[1].NoClockApproved = true
	got = calc(t, s)
	expect(t, "approved: the hour is taxable", [2]int{got[1].Minutes, got[1].Taxable}, [2]int{60, 60})
}

func TestACardOfAnotherWorkerDoesNotChangeThePending(t *testing.T) {
	s := scenario{rules: fourHours(), workers: []Worker{{ID: 1, SunOff: true, Rate: 6000}, {ID: 2, SunOff: true, Rate: 6000}}}
	reg := approved(t, 1, "2026-11-04T17:00", "2026-11-04T19:00")
	reg.NoClock = true
	other := Registration{ID: 2, WorkerID: 2, Start: at(t, "2026-11-04T17:00"), End: at(t, "2026-11-04T20:00"), Approved: true}
	s.regs = []Registration{reg, other}
	s.att = []Attendance{{WorkerID: 2, Start: at(t, "2026-11-04T08:00"), End: at(t, "2026-11-04T20:00")}}
	got := calc(t, s)
	expect(t, "pending of the first", [2]int{got[0].UnclockedMinutes, got[1].Minutes}, [2]int{120, 180})
}

func TestAFullyClockedRegistrationHasNothingPending(t *testing.T) {
	s := noClock(t, false)
	s.att = []Attendance{present(t, "2026-11-04T08:00", "2026-11-04T19:00")}
	got := calc(t, s)[0]
	expect(t, "all of it is paid and nothing waits", [3]int{got.Minutes, len(got.Unclocked), got.UnclockedMinutes}, [3]int{120, 0, 0})
	s.regs[0].NoClockApproved = true
	got = calc(t, s)[0]
	expect(t, "approval adds nothing", [2]any{got.UnclockedPaid, got.Minutes}, [2]any{false, 120})
}

func TestOnlyTheHeadIsUnclockedWhenTheAttendanceRunsToTheEnd(t *testing.T) {
	s := noClock(t, false)
	s.att = []Attendance{present(t, "2026-11-04T18:00", "2026-11-04T19:30")}
	got := calc(t, s)[0]
	expect(t, "head only", [3]int{got.Minutes, got.UnclockedMinutes, len(got.Unclocked)}, [3]int{60, 60, 1})
}
