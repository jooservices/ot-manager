package overtime

import (
	"math"
	"slices"
)

// Registration is an overtime request. Only approved requests are paid.
type Registration struct {
	ID       int
	WorkerID int
	Start    Minute
	End      Minute
	Approved bool
	NoClock  bool // overtime without clocking: the registered hours are paid as they are, whatever the attendance says
}

// Attendance is the time a worker was present. It is matched to a registration by worker and by the day of its start.
type Attendance struct {
	WorkerID int
	Start    Minute
	End      Minute
}

// Input is everything a calculation needs.
type Input struct {
	Rules         Rules
	Calendar      Calendar
	Workers       []Worker
	Registrations []Registration
	Attendance    []Attendance
}

// Status says why a registration is or is not paid.
type Status uint8

// Statuses of a registration.
const (
	Paid Status = iota
	UnknownWorker
	NotApproved
	NoAttendance
	NoOverlap
)

// Segment is the overtime of one registration on one calendar day in one band.
type Segment struct {
	Day         int64
	Band        Band
	Type        DayType
	Coef        float64
	Minutes     int
	DayExcess   int
	MonthExcess int
	YearExcess  int
	Taxable     int
	Money       int64
	TaxMoney    int64
	raw         float64
	rawTax      float64
}

// RegResult is the outcome for one registration. Money is in whole units, rounded per segment.
type RegResult struct {
	RegistrationID int
	WorkerID       int
	Month          int
	Status         Status
	Paid           Window
	Minutes        int
	DayExcess      int
	MonthExcess    int
	YearExcess     int
	Taxable        int
	Money          int64
	TaxMoney       int64
	Segments       []Segment
}

// Result holds one RegResult per input registration, in the same order.
type Result struct{ Registrations []RegResult }

type attKey struct {
	worker int
	day    int64
}

type paidWindow struct {
	reg int
	Window
}

// Calculate pays every approved registration for the time the worker was present inside the approved window.
// Hours over the day, month or year cap, counted in time order per worker, are taxable.
// A registration belongs to the month of its start; the caps use the month and year of each minute.
func Calculate(in Input) Result {
	workers := indexWorkers(in.Workers)
	att := indexAttendance(in.Attendance)
	res := make([]RegResult, len(in.Registrations))
	perWorker := map[int][]paidWindow{}
	for i, r := range in.Registrations {
		_, known := workers[r.WorkerID]
		win, status := paidWindowOf(r, known, att)
		res[i] = RegResult{RegistrationID: r.ID, WorkerID: r.WorkerID, Month: r.Start.MonthKey(), Status: status, Paid: win}
		if status == Paid {
			perWorker[r.WorkerID] = append(perWorker[r.WorkerID], paidWindow{reg: i, Window: win})
		}
	}
	for id, wins := range perWorker {
		accumulate(res, workers[id], in, wins)
	}
	for i := range res {
		finalize(&res[i])
	}
	return Result{Registrations: res}
}

func indexWorkers(ws []Worker) map[int]Worker {
	m := make(map[int]Worker, len(ws))
	for _, w := range ws {
		m[w.ID] = w
	}
	return m
}

// indexAttendance keeps, for a worker and day, the widest presence when a day has several records.
func indexAttendance(as []Attendance) map[attKey]Window {
	m := make(map[attKey]Window, len(as))
	for _, a := range as {
		k := attKey{a.WorkerID, a.Start.Day()}
		cur, ok := m[k]
		if !ok {
			m[k] = Window{a.Start, a.End}
			continue
		}
		m[k] = Window{min(cur.Start, a.Start), max(cur.End, a.End)}
	}
	return m
}

func paidWindowOf(r Registration, known bool, att map[attKey]Window) (Window, Status) {
	if !known {
		return Window{}, UnknownWorker
	}
	if !r.Approved {
		return Window{}, NotApproved
	}
	if r.NoClock {
		return Window{r.Start, r.End}, Paid
	}
	p, ok := att[attKey{r.WorkerID, r.Start.Day()}]
	if !ok {
		return Window{}, NoAttendance
	}
	w := Window{max(r.Start, p.Start), min(r.End, p.End)}
	if w.Minutes() == 0 {
		return Window{}, NoOverlap
	}
	return w, Paid
}

type minuteRef struct {
	at  Minute
	reg int
}

func expand(wins []paidWindow) []minuteRef {
	var out []minuteRef
	for _, w := range wins {
		for m := w.Start; m < w.End; m++ {
			out = append(out, minuteRef{at: m, reg: w.reg})
		}
	}
	slices.SortStableFunc(out, func(a, b minuteRef) int { return int(a.at - b.at) })
	// An hour registered twice is one hour: only the first registration keeps a minute that others also cover.
	return slices.CompactFunc(out, func(a, b minuteRef) bool { return a.at == b.at })
}

func daytimeDays(minutes []minuteRef) map[int64]struct{} {
	set := map[int64]struct{}{}
	for _, m := range minutes {
		if bandOf(m.at.OfDay()) == Daytime {
			set[m.at.Day()] = struct{}{}
		}
	}
	return set
}

type counters struct {
	day   map[int64]int
	month map[int]int
	year  map[int]int
}

type excess struct{ day, month, year bool }

func (e excess) taxable() bool { return e.day || e.month || e.year }

func (c *counters) add(at Minute, t DayType, r Rules, w Worker) excess {
	d, mk, y := at.Day(), at.MonthKey(), at.Year()
	c.day[d]++
	c.month[mk]++
	c.year[y]++
	return excess{day: c.day[d] > r.dayCap(t, w), month: c.month[mk] > r.MonthCap, year: c.year[y] > r.YearCap}
}

func accumulate(res []RegResult, w Worker, in Input, wins []paidWindow) {
	minutes := expand(wins)
	hasDay := daytimeDays(minutes)
	c := &counters{day: map[int64]int{}, month: map[int]int{}, year: map[int]int{}}
	perMinute := w.Rate / 60
	for _, m := range minutes {
		day := m.at.Day()
		t := in.Calendar.TypeOf(w, day)
		b := bandOf(m.at.OfDay())
		_, dayOT := hasDay[day]
		coef := in.Rules.coefficient(t, b, dayOT)
		res[m.reg].addMinute(day, b, t, coef, c.add(m.at, t, in.Rules, w), perMinute*coef)
	}
}

func (r *RegResult) addMinute(day int64, b Band, t DayType, coef float64, x excess, money float64) {
	i := slices.IndexFunc(r.Segments, func(s Segment) bool { return s.Day == day && s.Band == b })
	if i < 0 {
		r.Segments = append(r.Segments, Segment{Day: day, Band: b, Type: t, Coef: coef})
		i = len(r.Segments) - 1
	}
	s := &r.Segments[i]
	s.Minutes++
	s.DayExcess += flag(x.day)
	s.MonthExcess += flag(x.month)
	s.YearExcess += flag(x.year)
	s.raw += money
	if x.taxable() {
		s.Taxable++
		s.rawTax += money
	}
}

func flag(b bool) int {
	if b {
		return 1
	}
	return 0
}

// finalize rounds money per segment and sums the segments into the registration.
// Segments are already in time order: the minutes of a registration are processed in time order.
func finalize(r *RegResult) {
	for i := range r.Segments {
		s := &r.Segments[i]
		s.Money = int64(math.Round(s.raw))
		s.TaxMoney = int64(math.Round(s.rawTax))
		r.Minutes += s.Minutes
		r.DayExcess += s.DayExcess
		r.MonthExcess += s.MonthExcess
		r.YearExcess += s.YearExcess
		r.Taxable += s.Taxable
		r.Money += s.Money
		r.TaxMoney += s.TaxMoney
	}
}
