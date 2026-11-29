package overtime

import (
	"testing"
	"time"
)

const layout = "2006-01-02T15:04"

func at(t *testing.T, s string) Minute {
	t.Helper()
	v, err := time.Parse(layout, s)
	if err != nil {
		t.Fatalf("bad time %q: %v", s, err)
	}
	return MinuteOf(v)
}

func date(t *testing.T, s string) time.Time {
	t.Helper()
	v, err := time.Parse("2006-01-02", s)
	if err != nil {
		t.Fatalf("bad date %q: %v", s, err)
	}
	return v
}

// reg builds an approved registration of worker 1 and attendance covering the same window.
type scenario struct {
	rules    Rules
	workers  []Worker
	holidays []string
	regs     []Registration
	att      []Attendance
}

func (s scenario) input(t *testing.T) Input {
	t.Helper()
	days := make([]time.Time, len(s.holidays))
	for i, h := range s.holidays {
		days[i] = date(t, h)
	}
	return Input{Rules: s.rules, Calendar: NewCalendar(days), Workers: s.workers, Registrations: s.regs, Attendance: s.att}
}

func worker(rate float64) []Worker { return []Worker{{ID: 1, SunOff: true, Rate: rate}} }

func approved(t *testing.T, id int, start, end string) Registration {
	t.Helper()
	return Registration{ID: id, WorkerID: 1, Start: at(t, start), End: at(t, end), Approved: true}
}

func present(t *testing.T, start, end string) Attendance {
	t.Helper()
	return Attendance{WorkerID: 1, Start: at(t, start), End: at(t, end)}
}
