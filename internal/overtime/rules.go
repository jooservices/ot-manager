package overtime

import "errors"

// DayType says how a calendar day is paid for a worker.
type DayType uint8

// Day types, in the order used by the rule tables.
const (
	Ordinary DayType = iota
	RestDay
	Holiday
	dayTypes
)

// Band is the part of a calendar day an overtime minute falls in.
type Band uint8

// Bands of a calendar day.
const (
	Early   Band = iota // 0h-6h
	Daytime             // 6h-22h
	Night               // 22h-24h
)

// Coefficient columns of Rules.Coef.
const (
	CoefDaytime         = iota // 6h-22h
	CoefNightWithDay           // 22h-24h when the same calendar day already has daytime overtime
	CoefNightWithoutDay        // 22h-24h otherwise
	CoefEarly                  // 0h-6h
	coefColumns
)

// Rules are the settings every calculation depends on. Caps are in minutes.
type Rules struct {
	DayCap   [dayTypes]int
	MonthCap int
	YearCap  int
	Coef     [dayTypes][coefColumns]float64
}

// DefaultRules returns the statutory defaults: caps 4.75h, 12h, 12h a day, 40h a month, 200h a year.
func DefaultRules() Rules {
	return Rules{
		DayCap:   [dayTypes]int{285, 12 * 60, 12 * 60},
		MonthCap: 40 * 60,
		YearCap:  200 * 60,
		Coef: [dayTypes][coefColumns]float64{
			Ordinary: {1.5, 2.1, 2, 2},
			RestDay:  {2, 2.7, 2.7, 2.7},
			Holiday:  {3, 3.9, 3.9, 3.9},
		},
	}
}

// ErrInvalidRules is returned by Validate.
var ErrInvalidRules = errors.New("invalid overtime rules")

// Validate checks that every value is positive, no daily cap exceeds 24 hours and the year cap is not below the month cap.
func (r Rules) Validate() error {
	for _, v := range r.DayCap {
		if v <= 0 || v > minutesPerDay {
			return errors.Join(ErrInvalidRules, errors.New("day cap must be between 1 minute and 24 hours"))
		}
	}
	if r.MonthCap <= 0 || r.YearCap <= 0 {
		return errors.Join(ErrInvalidRules, errors.New("month and year caps must be positive"))
	}
	if r.YearCap < r.MonthCap {
		return errors.Join(ErrInvalidRules, errors.New("year cap must not be below the month cap"))
	}
	for _, row := range r.Coef {
		for _, c := range row {
			if c <= 0 {
				return errors.Join(ErrInvalidRules, errors.New("coefficients must be positive"))
			}
		}
	}
	return nil
}

// dayCap is the daily cap in minutes: on an ordinary day the worker's own (their department's) when it has one.
func (r Rules) dayCap(t DayType, w Worker) int {
	if t == Ordinary && w.OrdinaryCap > 0 {
		return w.OrdinaryCap
	}
	return r.DayCap[t]
}

// coefficient picks the pay coefficient for a band.
func (r Rules) coefficient(t DayType, b Band, dayOvertimeBefore bool) float64 {
	row := r.Coef[t]
	switch {
	case b == Early:
		return row[CoefEarly]
	case b == Daytime:
		return row[CoefDaytime]
	case dayOvertimeBefore:
		return row[CoefNightWithDay]
	default:
		return row[CoefNightWithoutDay]
	}
}

func bandOf(minuteOfDay int) Band {
	switch {
	case minuteOfDay < earlyEnd:
		return Early
	case minuteOfDay < nightStart:
		return Daytime
	default:
		return Night
	}
}
