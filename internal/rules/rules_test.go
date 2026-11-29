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
	if e.DayCap != [3]int{240, 720, 720} || e.MonthCap != 2400 || e.YearCap != 12000 || e.Coef[0][1] != 2.1 {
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
