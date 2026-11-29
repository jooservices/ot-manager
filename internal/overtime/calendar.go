package overtime

import "time"

// Worker is a person whose overtime is calculated. Rate is the pay for one hour.
type Worker struct {
	ID     int
	SatOff bool
	SunOff bool
	Rate   float64
	// OrdinaryCap is the daily cap on an ordinary day in minutes for this worker's department; 0 uses the rule.
	OrdinaryCap int
}

// Calendar knows the public holidays. A holiday wins over the weekly rest days.
type Calendar struct{ holidays map[int64]struct{} }

// NewCalendar builds a calendar from holiday dates; only the date of each value matters.
func NewCalendar(days []time.Time) Calendar {
	set := make(map[int64]struct{}, len(days))
	for _, d := range days {
		set[MinuteOf(d).Day()] = struct{}{}
	}
	return Calendar{holidays: set}
}

// TypeOf says how a day number (see Minute.Day) is paid for a worker.
func (c Calendar) TypeOf(w Worker, day int64) DayType {
	if _, ok := c.holidays[day]; ok {
		return Holiday
	}
	switch DayDate(day).Weekday() {
	case time.Sunday:
		return restIf(w.SunOff)
	case time.Saturday:
		return restIf(w.SatOff)
	default:
		return Ordinary
	}
}

func restIf(off bool) DayType {
	if off {
		return RestDay
	}
	return Ordinary
}
