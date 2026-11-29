package overtime

import (
	"testing"
	"time"
)

func TestMinuteConversions(t *testing.T) {
	m := at(t, "2026-11-24T23:30")
	if m.OfDay() != 23*60+30 {
		t.Fatalf("OfDay = %d", m.OfDay())
	}
	if got := DayDate(m.Day()).Format("2006-01-02"); got != "2026-11-24" {
		t.Fatalf("DayDate = %s", got)
	}
	if got := m.Time().Format(layout); got != "2026-11-24T23:30" {
		t.Fatalf("Time = %s", got)
	}
	if m.MonthKey() != 202611 || m.Year() != 2026 {
		t.Fatalf("MonthKey = %d Year = %d", m.MonthKey(), m.Year())
	}
}

func TestMinuteOfIgnoresTimeZone(t *testing.T) {
	zone := time.FixedZone("UTC+7", 7*3600)
	local := time.Date(2026, 11, 2, 17, 0, 0, 0, zone)
	if MinuteOf(local) != at(t, "2026-11-02T17:00") {
		t.Fatal("wall-clock fields must be used, not the instant")
	}
}

func TestWindowMinutes(t *testing.T) {
	cases := []struct {
		name string
		w    Window
		want int
	}{
		{"positive", Window{10, 70}, 60},
		{"empty", Window{10, 10}, 0},
		{"reversed", Window{70, 10}, 0},
	}
	for _, c := range cases {
		if got := c.w.Minutes(); got != c.want {
			t.Errorf("%s: %d, want %d", c.name, got, c.want)
		}
	}
}
