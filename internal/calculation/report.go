package calculation

import (
	"context"
	"fmt"
	"slices"
	"sort"

	"github.com/jooservices/ot-manager/internal/overtime"
)

// Service computes the report of a month from the repository.
type Service struct {
	src   Source
	rules Rules
}

// New returns a Service reading from src with the rules of rs.
func New(src Source, rs Rules) Service { return Service{src: src, rules: rs} }

// Report calculates every registration of the loaded files and returns the figures of month (year*100+month).
// Month 0 means the latest month that has data. The running yearly total counts every loaded month of the year.
func (s Service) Report(ctx context.Context, month int) (Report, error) {
	d, err := load(ctx, s.src, s.rules)
	if err != nil {
		return Report{}, err
	}
	if len(d.ot) == 0 {
		return emptyReport(), nil // without registrations there is nothing to pay; attendance alone pays nothing
	}
	p, err := prepare(d)
	if err != nil {
		return Report{}, err
	}
	months := monthsOf(d)
	if month == 0 && len(months) > 0 {
		month = months[len(months)-1]
	}
	return assemble(p, overtime.Calculate(p.input), month, months), nil
}

// emptyReport is the report when there is nothing to calculate.
func emptyReport() Report {
	return Report{Months: []int{}, Summary: []SummaryRow{}, Details: []DetailRow{}, Unregistered: []UnregisteredRow{}}
}

// monthsOf lists, ascending, the months that have rows in either file.
func monthsOf(d dataset) []int {
	months := []int{}
	for _, rows := range [][]dataRow{d.ot, d.att} {
		for _, r := range rows {
			if r.Month != 0 && !slices.Contains(months, r.Month) {
				months = append(months, r.Month)
			}
		}
	}
	sort.Ints(months)
	return months
}

// tally is what one person was paid in the month.
type tally struct {
	count, minutes, dayExcess, monthExcess, yearExcess, taxable int
	money, taxMoney                                             int64
}

func assemble(p *prepared, res overtime.Result, month int, months []int) Report {
	out := Report{Month: month, Months: months, Details: []DetailRow{}, Unregistered: []UnregisteredRow{}}
	if p.firstDay != 0 {
		out.FirstDay = isoDay(int64(p.firstDay) - excelEpoch)
	}
	tallies, year := map[int]*tally{}, map[int]int{}
	for i, r := range res.Registrations {
		if r.Month == month {
			out.Details = append(out.Details, p.detail(p.regs[i], r))
		}
		addTally(tallies, year, r, month)
	}
	out.Summary = p.summary(tallies, year)
	out.KPI = kpiOf(out.Summary, len(out.Details))
	out.Unregistered = p.unregisteredIn(month)
	out.Quality = p.quality(out)
	return out
}

// addTally adds a paid registration to the person's month and yearly figures.
func addTally(tallies map[int]*tally, year map[int]int, r overtime.RegResult, month int) {
	if r.Minutes == 0 {
		return
	}
	if r.Month/100 == month/100 && r.Month <= month {
		year[r.WorkerID] += r.Minutes
	}
	if r.Month != month {
		return
	}
	t := tallies[r.WorkerID]
	if t == nil {
		t = &tally{}
		tallies[r.WorkerID] = t
	}
	t.count++
	t.minutes += r.Minutes
	t.dayExcess += r.DayExcess
	t.monthExcess += r.MonthExcess
	t.yearExcess += r.YearExcess
	t.taxable += r.Taxable
	t.money += r.Money
	t.taxMoney += r.TaxMoney
}

func (p *prepared) summary(tallies map[int]*tally, year map[int]int) []SummaryRow {
	rows := make([]SummaryRow, 0, len(p.people))
	for _, pe := range p.people {
		t := tallies[pe.worker.ID]
		if t == nil {
			t = &tally{}
		}
		rows = append(rows, SummaryRow{
			EmployeeID: pe.emp.ID, Code: pe.emp.Code, Name: pe.emp.Name, DeptID: pe.dept.ID, DeptName: pe.dept.Name,
			Hourly: int64(pe.worker.Rate + 0.5), Count: t.count, Minutes: t.minutes, DayExcess: t.dayExcess, MonthExcess: t.monthExcess,
			YearExcess: t.yearExcess, Taxable: t.taxable, Money: t.money, TaxMoney: t.taxMoney, YearToDate: year[pe.worker.ID],
		})
	}
	return rows
}

func kpiOf(rows []SummaryRow, registered int) KPI {
	k := KPI{Registered: registered}
	for _, r := range rows {
		k.Minutes += r.Minutes
		k.Taxable += r.Taxable
		k.Money += r.Money
		k.TaxMoney += r.TaxMoney
	}
	return k
}

func (p *prepared) unregisteredIn(month int) []UnregisteredRow {
	out := []UnregisteredRow{}
	for _, f := range p.unregistered() {
		if f.rec.window.Start.MonthKey() != month {
			continue
		}
		e := f.rec.person.emp
		out = append(out, UnregisteredRow{Code: e.Code, Name: e.Name, Day: isoDay(f.rec.day), From: clock(f.rec.window.Start), To: clock(f.rec.window.End), Minutes: f.minutes})
	}
	return out
}

func (p *prepared) quality(r Report) Quality {
	q := Quality{Unregistered: len(r.Unregistered)}
	for _, pe := range p.people {
		if pe.emp.Salary == 0 && pe.emp.Hourly == 0 {
			q.NoSalary++
		}
	}
	for _, d := range r.Details {
		if d.EmployeeID == 0 {
			q.Unmatched++
		}
		if d.Late {
			q.Late++
		}
	}
	return q
}

var statusText = map[overtime.Status]string{
	overtime.UnknownWorker: "Không tìm thấy nhân sự",
	overtime.NotApproved:   "Chưa duyệt",
	overtime.NoAttendance:  "Không có chấm công",
	overtime.NoOverlap:     "Không giao nhau",
}

var typeNames = [...]string{overtime.Ordinary: DayOrdinary, overtime.RestDay: DayRest, overtime.Holiday: DayHoliday}

func isoDay(day int64) string { return overtime.DayDate(day).Format("2006-01-02") }

func clock(m overtime.Minute) string {
	return fmt.Sprintf("%02d:%02d", m.OfDay()/60, m.OfDay()%60)
}

// detail shapes one registration and its result.
func (p *prepared) detail(r registration, res overtime.RegResult) DetailRow {
	row := DetailRow{
		Index: r.index, Name: r.name, Day: isoDay(r.day), Weekday: int(overtime.DayDate(r.day).Weekday()),
		Start: clock(r.window.Start), End: clock(r.window.End), Minutes: res.Minutes,
		DayExcess: res.DayExcess, MonthExcess: res.MonthExcess, YearExcess: res.YearExcess, Taxable: res.Taxable,
		Money: res.Money, TaxMoney: res.TaxMoney, Status: statusText[res.Status], Late: r.late,
		Types: []string{}, Segments: segmentsOf(res.Segments),
	}
	row.Types = typesOf(res.Segments)
	if r.person != nil {
		row.EmployeeID, row.Code, row.DeptName = r.person.emp.ID, r.person.emp.Code, r.person.dept.Name
		p.addPresence(&row, r, res)
	}
	row.Note = noteOf(row, r)
	return row
}

// addPresence fills the recorded presence and, for a paid registration, the unpaid time after the approved end.
func (p *prepared) addPresence(row *DetailRow, r registration, res overtime.RegResult) {
	present, ok := p.presence[presenceKey{r.person.worker.ID, r.day}]
	if !ok || !r.approved {
		return
	}
	row.PresentFrom, row.PresentTo = clock(present.Start), clock(present.End)
	if res.Status == overtime.Paid {
		row.Extra = p.extra(r, present)
	}
}

func noteOf(row DetailRow, r registration) string {
	switch {
	case row.Status != "":
		return row.Status
	case row.Minutes < r.window.Minutes():
		return "Thực tế ít hơn giờ duyệt"
	case row.Extra > extraWorth:
		return fmt.Sprintf("Có mặt thêm %d phút ngoài giờ duyệt, không tính", row.Extra)
	}
	return "Đủ giờ duyệt"
}

func segmentsOf(segs []overtime.Segment) []SegmentRow {
	out := make([]SegmentRow, len(segs))
	for i, s := range segs {
		out[i] = SegmentRow{
			Day: isoDay(s.Day), Band: int(s.Band), Type: typeNames[s.Type], Coef: s.Coef, Minutes: s.Minutes,
			DayExcess: s.DayExcess, MonthExcess: s.MonthExcess, YearExcess: s.YearExcess, Taxable: s.Taxable, Money: s.Money, TaxMoney: s.TaxMoney,
		}
	}
	return out
}

// typesOf lists the kinds of day the segments fall on, once each, in the order ordinary, rest, holiday.
func typesOf(segs []overtime.Segment) []string {
	seen := [len(typeNames)]bool{}
	for _, s := range segs {
		seen[s.Type] = true
	}
	out := []string{}
	for t, name := range typeNames {
		if seen[t] {
			out = append(out, name)
		}
	}
	return out
}
