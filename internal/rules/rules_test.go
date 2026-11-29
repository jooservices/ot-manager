package rules

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
)

type memory struct {
	data   map[string]string
	getErr error
	putErr error
}

func (m *memory) Setting(_ context.Context, k string) (string, bool, error) {
	v, ok := m.data[k]
	return v, ok, m.getErr
}

func (m *memory) PutSetting(_ context.Context, k, v string) error {
	m.data[k] = v
	return m.putErr
}

func newMemory() *memory { return &memory{data: map[string]string{}} }

var ctx = context.Background()

func TestDefaultIsValidAndConvertsToMinutes(t *testing.T) {
	d := Default()
	if err := d.Validate(); err != nil {
		t.Fatal(err)
	}
	e := d.Engine()
	if e.DayCap != [3]int{285, 720, 720} || e.MonthCap != 2400 || e.YearCap != 12000 || e.Coef[0][1] != 2.1 {
		t.Fatalf("engine rules = %+v", e)
	}
}

func TestValidateRejects(t *testing.T) {
	bad := Default()
	bad.StandardHours = 0
	if err := bad.Validate(); !errors.Is(err, ErrInvalid) {
		t.Fatalf("standard hours: %v", err)
	}
	bad = Default()
	bad.YearCapHours = 1
	if err := bad.Validate(); !errors.Is(err, ErrInvalid) {
		t.Fatalf("year below month: %v", err)
	}
}

func TestGetPutRoundTrip(t *testing.T) {
	svc := New(newMemory())
	got, err := svc.Get(ctx)
	if err != nil || got != Default() {
		t.Fatalf("defaults expected, got %+v err %v", got, err)
	}
	want := Default()
	want.YearCapHours = 300
	want.StandardHours = 208
	if err := svc.Put(ctx, want); err != nil {
		t.Fatal(err)
	}
	if got, err = svc.Get(ctx); err != nil || got != want {
		t.Fatalf("stored settings = %+v err %v", got, err)
	}
}

func TestErrors(t *testing.T) {
	boom := errors.New("boom")
	if _, err := New(&memory{data: map[string]string{}, getErr: boom}).Get(ctx); !errors.Is(err, boom) {
		t.Errorf("get: %v", err)
	}
	if _, err := New(&memory{data: map[string]string{"rules": "{"}}).Get(ctx); err == nil {
		t.Error("corrupt stored settings must be reported")
	}
	invalid := Default()
	invalid.StandardHours = -1
	if err := New(newMemory()).Put(ctx, invalid); !errors.Is(err, ErrInvalid) {
		t.Errorf("put invalid: %v", err)
	}
	if err := New(&memory{data: map[string]string{}, putErr: boom}).Put(ctx, Default()); !errors.Is(err, boom) {
		t.Errorf("put store error: %v", err)
	}
	marshal = func(any) ([]byte, error) { return nil, boom }
	defer func() { marshal = json.Marshal }()
	if err := New(newMemory()).Put(ctx, Default()); !errors.Is(err, boom) {
		t.Errorf("put encoding error: %v", err)
	}
}

func TestValidateRefusesValuesThatCannotBeRight(t *testing.T) {
	cases := map[string]func(*Settings){
		"standard hours 2700":  func(s *Settings) { s.StandardHours = 2700 },
		"coefficient below 1":  func(s *Settings) { s.Coefficients.Ordinary[0] = 0.1 },
		"coefficient above 10": func(s *Settings) { s.Coefficients.Holiday[3] = 100 },
		"month below day cap":  func(s *Settings) { s.MonthCapHours = 2 },
		"month over 1.5 std":   func(s *Settings) { s.MonthCapHours = 400; s.YearCapHours = 400 },
		"year over 12 months":  func(s *Settings) { s.YearCapHours = 1000 },
	}
	for name, change := range cases {
		s := Default()
		change(&s)
		err := s.Validate()
		if !errors.Is(err, ErrInvalid) || Reason(err) == "" {
			t.Errorf("%s: %v", name, err)
		}
	}
	s := Default()
	s.StandardHours = 176
	if err := s.Validate(); err != nil {
		t.Errorf("176 standard hours is fine: %v", err)
	}
}

func TestReasonOfAnEngineErrorIsTheGeneralOne(t *testing.T) {
	s := Default()
	s.DayCapHours.Ordinary = 30
	err := s.Validate()
	if !errors.Is(err, ErrInvalid) || Reason(err) == "" {
		t.Fatalf("day cap: %v", err)
	}
	if problem := Reason(errors.New("x")); problem == "" {
		t.Error("an unknown error still has a reason")
	}
}

func TestAProblemIsOnlyTheInvalidRulesError(t *testing.T) {
	s := Default()
	s.StandardHours = 0
	if errors.Is(s.Validate(), errors.New("something else")) {
		t.Error("a problem must not match other errors")
	}
}
