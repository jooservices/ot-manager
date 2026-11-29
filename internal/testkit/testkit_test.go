package testkit

import (
	"errors"
	"testing"
)

// recorder is a testing.TB that records failures instead of failing; Fatalf stops the goroutine like the real one.
type recorder struct {
	testing.TB
	failed []string
}

func (r *recorder) Helper()                   {}
func (r *recorder) Errorf(f string, a ...any) { r.failed = append(r.failed, f) }
func (r *recorder) Fatalf(f string, a ...any) { r.failed = append(r.failed, f); panic(stop{}) }

type stop struct{}

// run executes fn against a recorder and returns the recorded failures.
func run(fn func(testing.TB)) []string {
	r := &recorder{}
	func() {
		defer func() {
			if v := recover(); v != nil {
				if _, ok := v.(stop); !ok {
					panic(v)
				}
			}
		}()
		fn(r)
	}()
	return r.failed
}

func TestPassingAssertionsRecordNothing(t *testing.T) {
	boom := errors.New("boom")
	failed := run(func(tb testing.TB) {
		if Must(5, nil).At(tb) != 5 {
			tb.Errorf("must")
		}
		NoError(tb, nil)
		Eq(tb, "eq", 1, 1)
		ErrIs(tb, "is", errors.Join(boom, errors.New("x")), boom)
		Fails(tb, "fails", boom)
	})
	if len(failed) != 0 {
		t.Fatalf("failures = %v", failed)
	}
}

func TestFailingAssertionsAreRecorded(t *testing.T) {
	boom := errors.New("boom")
	cases := map[string]func(testing.TB){
		"must":    func(tb testing.TB) { Must(1, boom).At(tb) },
		"noerror": func(tb testing.TB) { NoError(tb, boom) },
		"eq":      func(tb testing.TB) { Eq(tb, "eq", 1, 2) },
		"errs":    func(tb testing.TB) { ErrIs(tb, "is", errors.New("other"), boom) },
		"fails":   func(tb testing.TB) { Fails(tb, "fails", nil) },
	}
	for name, fn := range cases {
		if len(run(fn)) != 1 {
			t.Errorf("%s: expected exactly one failure", name)
		}
	}
}

func TestUnrelatedPanicsAreNotSwallowed(t *testing.T) {
	defer func() {
		if recover() == nil {
			t.Fatal("the unrelated panic must propagate")
		}
	}()
	run(func(testing.TB) { panic("other") })
}
