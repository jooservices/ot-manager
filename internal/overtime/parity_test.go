package overtime

import (
	"encoding/json"
	"os"
	"testing"
	"time"
)

// parity.json is a full dataset (45 workers, 5 months) with results produced by an independent
// minute-by-minute reference. The engine must reproduce every employee-month exactly.
type parityFile struct {
	Holidays []string `json:"holidays"`
	Workers  []struct {
		ID     int     `json:"id"`
		SatOff bool    `json:"satOff"`
		SunOff bool    `json:"sunOff"`
		Rate   float64 `json:"rate"`
	} `json:"workers"`
	Registrations []struct {
		ID       int    `json:"id"`
		Worker   int    `json:"worker"`
		Start    string `json:"start"`
		End      string `json:"end"`
		Approved bool   `json:"approved"`
	} `json:"registrations"`
	Attendance []struct {
		Worker int    `json:"worker"`
		Start  string `json:"start"`
		End    string `json:"end"`
	} `json:"attendance"`
	Expected []struct {
		Worker      int   `json:"worker"`
		Month       int   `json:"month"`
		Minutes     int   `json:"minutes"`
		Taxable     int   `json:"taxable"`
		DayExcess   int   `json:"dayExcess"`
		MonthExcess int   `json:"monthExcess"`
		YearExcess  int   `json:"yearExcess"`
		Money       int64 `json:"money"`
		TaxMoney    int64 `json:"taxMoney"`
	} `json:"expected"`
}

type totals struct {
	minutes, taxable, dayX, monthX, yearX int
	money, taxMoney                       int64
}

func loadParity(t *testing.T) parityFile {
	t.Helper()
	raw, err := os.ReadFile("testdata/parity.json")
	if err != nil {
		t.Fatal(err)
	}
	var f parityFile
	if err := json.Unmarshal(raw, &f); err != nil {
		t.Fatal(err)
	}
	return f
}

func (f parityFile) input(t *testing.T) Input {
	t.Helper()
	holidays := make([]time.Time, len(f.Holidays))
	for i, h := range f.Holidays {
		holidays[i] = date(t, h)
	}
	in := Input{Rules: DefaultRules(), Calendar: NewCalendar(holidays)}
	for _, w := range f.Workers {
		in.Workers = append(in.Workers, Worker{ID: w.ID, SatOff: w.SatOff, SunOff: w.SunOff, Rate: w.Rate})
	}
	for _, r := range f.Registrations {
		in.Registrations = append(in.Registrations, Registration{ID: r.ID, WorkerID: r.Worker, Start: at(t, r.Start), End: at(t, r.End), Approved: r.Approved})
	}
	for _, a := range f.Attendance {
		in.Attendance = append(in.Attendance, Attendance{WorkerID: a.Worker, Start: at(t, a.Start), End: at(t, a.End)})
	}
	return in
}

func sumByWorkerMonth(rs []RegResult) map[[2]int]totals {
	got := map[[2]int]totals{}
	for _, r := range rs {
		k := [2]int{r.WorkerID, r.Month}
		v := got[k]
		v.minutes += r.Minutes
		v.taxable += r.Taxable
		v.dayX += r.DayExcess
		v.monthX += r.MonthExcess
		v.yearX += r.YearExcess
		v.money += r.Money
		v.taxMoney += r.TaxMoney
		got[k] = v
	}
	return got
}

func TestParityWithReference(t *testing.T) {
	f := loadParity(t)
	got := sumByWorkerMonth(Calculate(f.input(t)).Registrations)
	for _, e := range f.Expected {
		want := totals{e.Minutes, e.Taxable, e.DayExcess, e.MonthExcess, e.YearExcess, e.Money, e.TaxMoney}
		if v := got[[2]int{e.Worker, e.Month}]; v != want {
			t.Errorf("worker %d month %d: got %+v, want %+v", e.Worker, e.Month, v, want)
		}
	}
	paid := 0
	for _, v := range got {
		if v.minutes > 0 {
			paid++
		}
	}
	if len(f.Expected) != 120 || paid != 120 {
		t.Fatalf("expected 120 employee-months, reference has %d, engine paid %d", len(f.Expected), paid)
	}
}
