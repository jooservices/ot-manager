// Package testkit holds the small assertions the tests share, so a test reads as a list of facts
// and stays under the complexity limit.
package testkit

import (
	"errors"
	"testing"
)

// Result is a value together with the error that came with it, so a call returning both can be
// passed on in one piece: Must(store.Get(id)).At(t).
type Result[T any] struct {
	v   T
	err error
}

// Must wraps the two results of a call.
func Must[T any](v T, err error) Result[T] { return Result[T]{v, err} }

// At returns the value and fails the test at once when the call returned an error.
func (r Result[T]) At(t testing.TB) T {
	t.Helper()
	if r.err != nil {
		t.Fatalf("unexpected error: %v", r.err)
	}
	return r.v
}

// NoError fails the test at once when err is not nil.
func NoError(t testing.TB, err error) {
	t.Helper()
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
}

// Eq reports a failure when got differs from want.
func Eq[T comparable](t testing.TB, name string, got, want T) {
	t.Helper()
	if got != want {
		t.Errorf("%s: got %+v, want %+v", name, got, want)
	}
}

// ErrIs reports a failure when err does not wrap target.
func ErrIs(t testing.TB, name string, err, target error) {
	t.Helper()
	if !errors.Is(err, target) {
		t.Errorf("%s: error %v, want %v", name, err, target)
	}
}

// Fails reports a failure when err is nil.
func Fails(t testing.TB, name string, err error) {
	t.Helper()
	if err == nil {
		t.Errorf("%s: expected an error", name)
	}
}
