package calculation

import (
	"sort"
	"time"

	"github.com/jooservices/ot-manager/internal/overtime"
)

const (
	unregisteredMin = 60   // minutes of unregistered presence worth reporting
	breakBetween    = 120  // a gap this short between two approved windows is a break, not extra work
	dayEnds         = 1020 // 17:00, minutes after midnight
	saturdayEnds    = 720  // 12:00
	dayStarts       = 480  // 08:00
	extraWorth      = 15   // minutes of unpaid presence after the approved end worth a note
)

// interval is [from, to) in minutes since 1970.
type interval struct{ from, to int64 }

func (iv interval) length() int64 { return iv.to - iv.from }

// subtract removes cut from every interval, keeping what is left in order.
func subtract(ivs []interval, cut interval) []interval {
	var out []interval
	for _, iv := range ivs {
		if cut.to <= iv.from || cut.from >= iv.to {
			out = append(out, iv)
			continue
		}
		out = appendIfAny(out, interval{iv.from, min(iv.to, cut.from)})
		out = appendIfAny(out, interval{max(iv.from, cut.to), iv.to})
	}
	return out
}

func appendIfAny(list []interval, iv interval) []interval {
	if iv.length() > 0 {
		return append(list, iv)
	}
	return list
}

func total(ivs []interval) int {
	n := int64(0)
	for _, iv := range ivs {
		n += iv.length()
	}
	return int(n)
}

func window(w overtime.Window) interval { return interval{int64(w.Start), int64(w.End)} }

// othersOf returns the windows of the registrations of the same person other than r.
func (p *prepared) othersOf(r registration) []interval {
	var out []interval
	for _, i := range p.byWorker[r.person.worker.ID] {
		if i != r.index {
			out = append(out, window(p.regs[i].window))
		}
	}
	return out
}

func (p *prepared) ordinary(pe *person, day int64) bool {
	return p.calendar.TypeOf(pe.worker, day) == overtime.Ordinary
}

// extra is the time a person stayed after the approved end that no registration pays for. Nothing is counted
// when the approved window ends inside normal hours of an ordinary day, or when another approved window
// follows within two hours (a break).
func (p *prepared) extra(r registration, present overtime.Window) int {
	endOfDay := int64(r.window.End) - r.day*minutesPerDay
	if p.ordinary(r.person, r.day) && endOfDay > 0 && endOfDay < dayEnds {
		return 0
	}
	from, to := int64(r.window.End), int64(present.End)
	if to <= from {
		return 0
	}
	others := p.othersOf(r)
	if nextStart(others, from)-from <= breakBetween {
		return 0
	}
	rest := []interval{{from, to}}
	for _, o := range others {
		rest = subtract(rest, o)
	}
	return total(rest)
}

// nextStart is the earliest start at or after from; a very large number when there is none.
func nextStart(ivs []interval, from int64) int64 {
	next := int64(1) << 60
	for _, iv := range ivs {
		if iv.from >= from {
			next = min(next, iv.from)
		}
	}
	return next
}

// unregistered lists the days a person was present outside normal hours with no registration covering the time.
func (p *prepared) unregistered() []unregisteredFinding {
	var out []unregisteredFinding
	for _, rec := range p.records {
		rest := total(p.uncovered(rec))
		if rest >= unregisteredMin {
			out = append(out, unregisteredFinding{rec, rest})
		}
	}
	sort.SliceStable(out, func(a, b int) bool {
		if out[a].rec.day != out[b].rec.day {
			return out[a].rec.day < out[b].rec.day
		}
		return out[a].rec.person.emp.Code < out[b].rec.person.emp.Code
	})
	return out
}

type unregisteredFinding struct {
	rec     record
	minutes int
}

// uncovered is the presence of a record minus normal hours (ordinary days only) and minus every registration of the person.
func (p *prepared) uncovered(rec record) []interval {
	ivs := []interval{window(rec.window)}
	if p.ordinary(rec.person, rec.day) {
		ends := int64(dayEnds)
		if overtime.DayDate(rec.day).Weekday() == time.Saturday {
			ends = saturdayEnds
		}
		ivs = subtract(ivs, interval{rec.day*minutesPerDay + dayStarts, rec.day*minutesPerDay + ends})
	}
	for _, i := range p.byWorker[rec.person.worker.ID] {
		ivs = subtract(ivs, window(p.regs[i].window))
	}
	return ivs
}
