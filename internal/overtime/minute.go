// Package overtime computes overtime pay and taxable overtime from approved registrations and attendance.
// It is pure business logic: no database, no HTTP, no file formats.
package overtime

import "time"

const (
	minutesPerDay = 24 * 60
	earlyEnd      = 6 * 60  // 0h-6h band ends
	nightStart    = 22 * 60 // 22h-24h band starts
)

// Minute is a wall-clock instant counted in minutes from 1970-01-01 00:00, with no time zone.
// Dates before 1970 are not supported.
type Minute int64

// MinuteOf converts the wall-clock fields of t (its own location) to a Minute.
func MinuteOf(t time.Time) Minute {
	local := time.Date(t.Year(), t.Month(), t.Day(), t.Hour(), t.Minute(), 0, 0, time.UTC)
	return Minute(local.Unix() / 60)
}

// Day is the number of days since 1970-01-01 of the calendar day that contains m.
func (m Minute) Day() int64 { return int64(m) / minutesPerDay }

// OfDay is the number of minutes since midnight of the calendar day that contains m.
func (m Minute) OfDay() int { return int(int64(m) % minutesPerDay) }

// Time returns m as a UTC time carrying the wall-clock fields.
func (m Minute) Time() time.Time { return time.Unix(int64(m)*60, 0).UTC() }

// DayDate returns the date (UTC midnight) of a day number from Minute.Day.
func DayDate(day int64) time.Time { return time.Unix(day*86400, 0).UTC() }

// MonthKey is year*100+month of the calendar day that contains m.
func (m Minute) MonthKey() int {
	t := m.Time()
	return t.Year()*100 + int(t.Month())
}

// Year is the calendar year of m.
func (m Minute) Year() int { return m.Time().Year() }

// Window is the half-open interval [Start, End).
type Window struct{ Start, End Minute }

// Minutes is the length of the window in minutes; it is never negative.
func (w Window) Minutes() int {
	if w.End <= w.Start {
		return 0
	}
	return int(w.End - w.Start)
}
