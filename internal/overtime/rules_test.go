package overtime

import (
	"errors"
	"testing"
)

func TestDefaultRulesAreValid(t *testing.T) {
	r := DefaultRules()
	if err := r.Validate(); err != nil {
		t.Fatal(err)
	}
	if r.DayCap[Ordinary] != 285 || r.DayCap[RestDay] != 720 || r.DayCap[Holiday] != 720 || r.MonthCap != 2400 || r.YearCap != 12000 {
		t.Fatalf("caps = %+v", r)
	}
}

func TestValidateRejects(t *testing.T) {
	cases := map[string]func(*Rules){
		"day cap zero":        func(r *Rules) { r.DayCap[Ordinary] = 0 },
		"day cap over 24h":    func(r *Rules) { r.DayCap[RestDay] = 24*60 + 1 },
		"month cap zero":      func(r *Rules) { r.MonthCap = 0 },
		"year cap zero":       func(r *Rules) { r.YearCap = 0 },
		"year below month":    func(r *Rules) { r.YearCap = r.MonthCap - 1 },
		"coefficient zero":    func(r *Rules) { r.Coef[Holiday][CoefEarly] = 0 },
		"coefficient missing": func(r *Rules) { r.Coef[Ordinary] = [coefColumns]float64{} },
	}
	for name, mutate := range cases {
		r := DefaultRules()
		mutate(&r)
		if err := r.Validate(); !errors.Is(err, ErrInvalidRules) {
			t.Errorf("%s: err = %v", name, err)
		}
	}
}

func TestCoefficient(t *testing.T) {
	r := DefaultRules()
	cases := []struct {
		t    DayType
		b    Band
		day  bool
		want float64
	}{
		{Ordinary, Daytime, false, 1.5},
		{Ordinary, Night, true, 2.1},
		{Ordinary, Night, false, 2},
		{Ordinary, Early, true, 2},
		{RestDay, Daytime, false, 2},
		{RestDay, Night, false, 2.7},
		{Holiday, Daytime, false, 3},
		{Holiday, Early, false, 3.9},
	}
	for _, c := range cases {
		if got := r.coefficient(c.t, c.b, c.day); got != c.want {
			t.Errorf("%v %v day=%v: %v, want %v", c.t, c.b, c.day, got, c.want)
		}
	}
}

func TestBandOf(t *testing.T) {
	cases := map[int]Band{0: Early, 359: Early, 360: Daytime, 1319: Daytime, 1320: Night, 1439: Night}
	for minute, want := range cases {
		if got := bandOf(minute); got != want {
			t.Errorf("minute %d: %v, want %v", minute, got, want)
		}
	}
}
