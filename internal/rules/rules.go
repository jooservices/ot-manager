// Package rules stores the settings the overtime calculation depends on and converts them between the
// units people use (hours) and the units the engine uses (minutes).
package rules

import (
	"context"
	"encoding/json"
	"errors"
	"math"

	"github.com/jooservices/ot-manager/internal/overtime"
)

// Store is the part of the repository this package needs.
type Store interface {
	Setting(ctx context.Context, key string) (string, bool, error)
	PutSetting(ctx context.Context, key, value string) error
}

const settingKey = "rules"

// marshal is json.Marshal; tests replace it to simulate an encoding failure.
var marshal = json.Marshal

// Settings are the rules in the units shown to people: hours, and hours per month for the pay divisor.
type Settings struct {
	DayCapHours   DayTypes[float64]    `json:"dayCapHours"`
	MonthCapHours float64              `json:"monthCapHours"`
	YearCapHours  float64              `json:"yearCapHours"`
	StandardHours float64              `json:"standardHours"`
	Coefficients  DayTypes[[4]float64] `json:"coefficients"`
}

// DayTypes holds one value for each kind of day.
type DayTypes[T any] struct {
	Ordinary T `json:"ordinary"`
	Rest     T `json:"rest"`
	Holiday  T `json:"holiday"`
}

// ErrInvalid is returned when the settings cannot be used.
var ErrInvalid = errors.New("invalid rules")

// Default returns the statutory defaults.
func Default() Settings {
	return Settings{
		DayCapHours:   DayTypes[float64]{Ordinary: 4.75, Rest: 12, Holiday: 12},
		MonthCapHours: 40,
		YearCapHours:  200,
		StandardHours: 200,
		Coefficients: DayTypes[[4]float64]{
			Ordinary: [4]float64{1.5, 2.1, 2, 2},
			Rest:     [4]float64{2, 2.7, 2.7, 2.7},
			Holiday:  [4]float64{3, 3.9, 3.9, 3.9},
		},
	}
}

func minutes(hours float64) int { return int(math.Round(hours * 60)) }

// Engine converts the settings to the engine's rules.
func (s Settings) Engine() overtime.Rules {
	return overtime.Rules{
		DayCap:   [3]int{minutes(s.DayCapHours.Ordinary), minutes(s.DayCapHours.Rest), minutes(s.DayCapHours.Holiday)},
		MonthCap: minutes(s.MonthCapHours),
		YearCap:  minutes(s.YearCapHours),
		Coef:     [3][4]float64{s.Coefficients.Ordinary, s.Coefficients.Rest, s.Coefficients.Holiday},
	}
}

// problem is an invalid setting with the reason to show the person.
type problem struct{ reason string }

func (p problem) Error() string      { return p.reason }
func (problem) Is(target error) bool { return target == ErrInvalid }

// Reason is what to tell the person about an error from Validate.
func Reason(err error) string {
	var p problem
	if errors.As(err, &p) {
		return p.Error()
	}
	return "mốc và hệ số phải lớn hơn 0, mốc ngày không quá 24 giờ, mốc năm không nhỏ hơn mốc tháng."
}

// The widest values that still make sense: a month has at most 31 days of 24 hours; OT pays at least the normal rate.
const (
	maxStandardHours  = 31 * 24
	minCoefficient    = 1
	maxCoefficient    = 10
	monthCapOverStd   = 1.5
	yearCapOverMonths = 12
)

// Validate checks the settings.
func (s Settings) Validate() error {
	if s.StandardHours <= 0 || s.StandardHours > maxStandardHours {
		return problem{"số giờ chuẩn mỗi tháng phải từ 1 đến 744 giờ (31 ngày × 24 giờ)."}
	}
	if err := s.Engine().Validate(); err != nil {
		return errors.Join(ErrInvalid, err)
	}
	return s.checkRanges()
}

// checkRanges refuses values that are above zero but cannot be right.
func (s Settings) checkRanges() error {
	for _, row := range [][4]float64{s.Coefficients.Ordinary, s.Coefficients.Rest, s.Coefficients.Holiday} {
		for _, c := range row {
			if c < minCoefficient || c > maxCoefficient {
				return problem{"hệ số OT phải từ 1 đến 10."}
			}
		}
	}
	switch {
	case s.MonthCapHours < max(s.DayCapHours.Ordinary, s.DayCapHours.Rest, s.DayCapHours.Holiday):
		return problem{"mốc OT mỗi tháng không được nhỏ hơn mốc mỗi ngày."}
	case s.MonthCapHours > s.StandardHours*monthCapOverStd:
		return problem{"mốc OT mỗi tháng không được vượt quá 1,5 lần số giờ chuẩn."}
	case s.YearCapHours > s.MonthCapHours*yearCapOverMonths:
		return problem{"mốc OT mỗi năm không được vượt quá 12 lần mốc mỗi tháng."}
	}
	return nil
}

// Service reads and writes the settings.
type Service struct{ st Store }

// New builds a service over a store.
func New(st Store) Service { return Service{st: st} }

// Get returns the stored settings, or the defaults when none were saved.
func (s Service) Get(ctx context.Context) (Settings, error) {
	raw, ok, err := s.st.Setting(ctx, settingKey)
	if err != nil || !ok {
		return Default(), err
	}
	var out Settings
	return out, json.Unmarshal([]byte(raw), &out)
}

// Put validates and stores the settings.
func (s Service) Put(ctx context.Context, v Settings) error {
	if err := v.Validate(); err != nil {
		return err
	}
	raw, err := marshal(v)
	if err != nil {
		return err
	}
	return s.st.PutSetting(ctx, settingKey, string(raw))
}
