package directory

import (
	"context"
	"time"

	"github.com/jooservices/ot-manager/internal/store"
)

// HolidayStore is what the holiday service needs from the repository.
type HolidayStore interface {
	Holidays(ctx context.Context) ([]store.Holiday, error)
	SaveHoliday(ctx context.Context, h store.Holiday) error
	DeleteHoliday(ctx context.Context, day string) error
	Setting(ctx context.Context, key string) (string, bool, error)
	PutSetting(ctx context.Context, key, value string) error
}

// Holidays is the public holiday service.
type Holidays struct{ st HolidayStore }

// NewHolidays builds the service over a store.
func NewHolidays(st HolidayStore) Holidays { return Holidays{st: st} }

const (
	dayLayout    = "2006-01-02"
	maxRangeDays = 31
	userSource   = "Thêm tay"
	seededKey    = "holidays_seeded"
)

// Default2026 lists the statutory paid holidays of 2026 (Article 112 of the Labour Code 2019 and Resolution 28/2026/QH16).
func Default2026() []store.Holiday {
	const law, resolution = "Điều 112 BLLĐ 2019", "NQ 28/2026/QH16"
	return []store.Holiday{
		{Day: "2026-01-01", Name: "Tết Dương lịch", Src: law},
		{Day: "2026-02-16", Name: "Tết Nguyên đán (29 tháng Chạp)", Src: law},
		{Day: "2026-02-17", Name: "Tết Nguyên đán (Mùng 1)", Src: law},
		{Day: "2026-02-18", Name: "Tết Nguyên đán (Mùng 2)", Src: law},
		{Day: "2026-02-19", Name: "Tết Nguyên đán (Mùng 3)", Src: law},
		{Day: "2026-02-20", Name: "Tết Nguyên đán (Mùng 4)", Src: law},
		{Day: "2026-04-26", Name: "Giỗ Tổ Hùng Vương (10/3 âm lịch)", Src: law},
		{Day: "2026-04-27", Name: "Nghỉ bù Giỗ Tổ Hùng Vương (26/4 trùng Chủ nhật)", Src: law},
		{Day: "2026-04-30", Name: "Ngày Giải phóng miền Nam", Src: law},
		{Day: "2026-05-01", Name: "Quốc tế Lao động", Src: law},
		{Day: "2026-09-01", Name: "Quốc khánh (ngày liền kề)", Src: law},
		{Day: "2026-09-02", Name: "Quốc khánh", Src: law},
		{Day: "2026-11-24", Name: "Ngày Văn hóa Việt Nam", Src: resolution},
	}
}

// EnsureDefaults adds the 2026 holidays the first time it runs and never again, so a holiday the user deletes stays deleted.
func (s Holidays) EnsureDefaults(ctx context.Context) error {
	if _, done, err := s.st.Setting(ctx, seededKey); done || err != nil {
		return err
	}
	for _, h := range Default2026() {
		if err := s.st.SaveHoliday(ctx, h); err != nil {
			return err
		}
	}
	return s.st.PutSetting(ctx, seededKey, "1")
}

// List returns every holiday by day.
func (s Holidays) List(ctx context.Context) ([]store.Holiday, error) { return s.st.Holidays(ctx) }

// Save adds a holiday or renames the one on the same day.
func (s Holidays) Save(ctx context.Context, day, name string) (store.Holiday, error) {
	if _, err := time.Parse(dayLayout, day); err != nil {
		return store.Holiday{}, ValidationError("Ngày không hợp lệ.")
	}
	if name == "" {
		return store.Holiday{}, ValidationError("Nhập tên ngày lễ.")
	}
	h := store.Holiday{Day: day, Name: name, Src: userSource}
	return h, s.st.SaveHoliday(ctx, h)
}

// SaveRange adds the same holiday to every day from..to (at most 31 days).
func (s Holidays) SaveRange(ctx context.Context, from, to, name string) (int, error) {
	a, errA := time.Parse(dayLayout, from)
	b, errB := time.Parse(dayLayout, to)
	switch {
	case errA != nil || errB != nil:
		return 0, ValidationError("Ngày không hợp lệ.")
	case b.Before(a):
		return 0, ValidationError("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.")
	case int(b.Sub(a).Hours()/24)+1 > maxRangeDays:
		return 0, ValidationError("Tối đa 31 ngày liên tiếp.")
	}
	n := 0
	for d := a; !d.After(b); d = d.AddDate(0, 0, 1) {
		if _, err := s.Save(ctx, d.Format(dayLayout), name); err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}

// Delete removes the holiday on a day.
func (s Holidays) Delete(ctx context.Context, day string) error { return s.st.DeleteHoliday(ctx, day) }
