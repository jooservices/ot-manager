// Package maintenance adds the sample data one part at a time and puts the application back to its factory
// state. It remembers what the data looked like right after a sample was added, so that a reset asks for
// confirmation only when the user changed something since.
package maintenance

import (
	"context"
	"errors"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/store"
)

const fingerprintKey = "seed_fingerprint"

// Store is the part of the repository this package uses.
type Store interface {
	Reset(ctx context.Context) error
	Fingerprint(ctx context.Context) (string, error)
	Setting(ctx context.Context, key string) (string, bool, error)
	PutSetting(ctx context.Context, key, value string) error
	Departments(ctx context.Context) ([]store.Department, error)
	Employees(ctx context.Context) ([]store.Employee, error)
	Holidays(ctx context.Context) ([]store.Holiday, error)
	FileInfo(ctx context.Context, kind store.Kind) (store.File, error)
}

// Holidays seeds the statutory holidays.
type Holidays interface {
	EnsureDefaults(ctx context.Context) error
}

// Seeder adds one part of the sample data.
type Seeder func(ctx context.Context, part string) error

// State says where the data stands.
type State struct {
	Empty    bool `json:"empty"`    // nothing but the factory defaults
	Pristine bool `json:"pristine"` // exactly what the sample data produced, untouched since
}

// Service is the maintenance service.
type Service struct {
	st   Store
	hol  Holidays
	seed Seeder
}

// New returns a Service.
func New(st Store, hol Holidays, seed Seeder) Service { return Service{st: st, hol: hol, seed: seed} }

// Seed adds a part of the sample data and remembers the resulting state.
func (s Service) Seed(ctx context.Context, part string) error {
	if err := s.seed(ctx, part); err != nil {
		return err
	}
	fp, err := s.st.Fingerprint(ctx)
	if err != nil {
		return err
	}
	return s.st.PutSetting(ctx, fingerprintKey, fp)
}

// Reset removes everything the user and the samples added and restores the default holidays.
func (s Service) Reset(ctx context.Context) error {
	if err := s.st.Reset(ctx); err != nil {
		return err
	}
	return s.hol.EnsureDefaults(ctx)
}

// State reports whether there is anything to reset and whether the user changed anything since the last sample.
func (s Service) State(ctx context.Context) (State, error) {
	empty, err := s.empty(ctx)
	if err != nil {
		return State{}, err
	}
	saved, ok, err := s.st.Setting(ctx, fingerprintKey)
	if err != nil || !ok {
		return State{Empty: empty}, err
	}
	now, err := s.st.Fingerprint(ctx)
	return State{Empty: empty, Pristine: now == saved}, err
}

// empty is true when there are no departments, people or files, no saved rules and only the default holidays.
func (s Service) empty(ctx context.Context) (bool, error) {
	depts, err := s.st.Departments(ctx)
	if err != nil {
		return false, err
	}
	emps, err := s.st.Employees(ctx)
	if err != nil {
		return false, err
	}
	days, err := s.st.Holidays(ctx)
	if err != nil {
		return false, err
	}
	_, hasRules, err := s.st.Setting(ctx, "rules")
	if err != nil {
		return false, err
	}
	files, err := s.files(ctx)
	return len(depts) == 0 && len(emps) == 0 && !hasRules && files == 0 && onlyDefaults(days), err
}

// files counts the files that are loaded.
func (s Service) files(ctx context.Context) (int, error) {
	n := 0
	for _, k := range []store.Kind{store.KindOvertime, store.KindAttendance} {
		_, err := s.st.FileInfo(ctx, k)
		if err == nil {
			n++
		} else if !errors.Is(err, store.ErrNotFound) {
			return 0, err
		}
	}
	return n, nil
}

// onlyDefaults is true when the holidays are exactly the default ones.
func onlyDefaults(days []store.Holiday) bool {
	want := directory.Default2026()
	if len(days) != len(want) {
		return false
	}
	for i, d := range days {
		if d != want[i] {
			return false
		}
	}
	return true
}
