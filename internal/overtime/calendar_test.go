package overtime

import (
	"testing"
	"time"
)

func TestTypeOf(t *testing.T) {
	cal := NewCalendar([]time.Time{date(t, "2026-11-24"), date(t, "2026-11-28")}) // Tuesday and Saturday
	monSat := Worker{ID: 1, SunOff: true}                                         // Mon-Sat department
	monFri := Worker{ID: 2, SatOff: true, SunOff: true}                           // Mon-Fri department
	noRest := Worker{ID: 3}                                                       // works every day
	cases := []struct {
		name string
		w    Worker
		day  string
		want DayType
	}{
		{"weekday", monSat, "2026-11-23", Ordinary},
		{"holiday", monSat, "2026-11-24", Holiday},
		{"holiday on a rest day", monFri, "2026-11-28", Holiday},
		{"saturday worked", monSat, "2026-11-07", Ordinary},
		{"saturday off", monFri, "2026-11-07", RestDay},
		{"sunday off", monSat, "2026-11-08", RestDay},
		{"sunday worked", noRest, "2026-11-08", Ordinary},
	}
	for _, c := range cases {
		if got := cal.TypeOf(c.w, at(t, c.day+"T00:00").Day()); got != c.want {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
}
