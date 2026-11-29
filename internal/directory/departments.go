package directory

import (
	"context"
	"regexp"
	"strings"
	"unicode"

	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/textfold"
)

// DepartmentStore is what the department service needs from the repository.
type DepartmentStore interface {
	Departments(ctx context.Context) ([]store.Department, error)
	Department(ctx context.Context, id int64) (store.Department, error)
	CreateDepartment(ctx context.Context, d store.Department) (int64, error)
	UpdateDepartment(ctx context.Context, d store.Department) error
	DeleteDepartment(ctx context.Context, id int64) error
	Employees(ctx context.Context) ([]store.Employee, error)
}

// DepartmentInput is what the user enters for a department. Key is ignored when updating.
type DepartmentInput struct {
	Name   string `json:"name"`
	Key    string `json:"key"`
	SatOff bool   `json:"satOff"`
	SunOff bool   `json:"sunOff"`
	// OrdinaryCap is the daily cap on overtime of an ordinary day in minutes; 0 uses the rule of the whole company.
	OrdinaryCap int64 `json:"ordinaryCap"`
}

// DepartmentView is a department with the number of people in it.
type DepartmentView struct {
	store.Department
	People int `json:"people"`
}

// Departments is the department service.
type Departments struct{ st DepartmentStore }

// NewDepartments builds the service over a store.
func NewDepartments(st DepartmentStore) Departments { return Departments{st: st} }

const capMessage = "Giới hạn OT ngày thường phải từ 0 (dùng mặc định) đến 24 giờ."

// validCap says whether a daily cap in minutes is allowed: 0 for the default, else up to 24 hours.
func validCap(minutes int64) bool { return minutes >= 0 && minutes <= 24*60 }

var keyPattern = regexp.MustCompile(`^[A-Z]{3,4}$`)

// List returns every department with its head count.
func (s Departments) List(ctx context.Context) ([]DepartmentView, error) {
	ds, err := s.st.Departments(ctx)
	if err != nil {
		return nil, err
	}
	people, err := s.st.Employees(ctx)
	if err != nil {
		return nil, err
	}
	count := map[int64]int{}
	for _, p := range people {
		count[p.DeptID]++
	}
	out := make([]DepartmentView, len(ds))
	for i, d := range ds {
		out[i] = DepartmentView{Department: d, People: count[d.ID]}
	}
	return out, nil
}

// Create adds a department. The key is 3 to 4 letters and starts every employee code of the department.
func (s Departments) Create(ctx context.Context, in DepartmentInput) (store.Department, error) {
	name, key := strings.TrimSpace(in.Name), strings.ToUpper(strings.TrimSpace(in.Key))
	if name == "" {
		return store.Department{}, ValidationError("Nhập tên phòng.")
	}
	if !keyPattern.MatchString(key) {
		return store.Department{}, ValidationError("Key phải gồm 3 đến 4 chữ cái.")
	}
	if !validCap(in.OrdinaryCap) {
		return store.Department{}, ValidationError(capMessage)
	}
	d := store.Department{Key: key, Name: name, SatOff: in.SatOff, SunOff: in.SunOff, OrdinaryCap: in.OrdinaryCap}
	id, err := s.st.CreateDepartment(ctx, d)
	if err != nil {
		return store.Department{}, explain(err, "Tên phòng hoặc key đã được dùng.", "")
	}
	d.ID = id
	return d, nil
}

// Update changes the name and the rest days of a department.
func (s Departments) Update(ctx context.Context, id int64, in DepartmentInput) (store.Department, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return store.Department{}, ValidationError("Nhập tên phòng.")
	}
	if !validCap(in.OrdinaryCap) {
		return store.Department{}, ValidationError(capMessage)
	}
	d, err := s.st.Department(ctx, id)
	if err != nil {
		return store.Department{}, err
	}
	d.Name, d.SatOff, d.SunOff, d.OrdinaryCap = name, in.SatOff, in.SunOff, in.OrdinaryCap
	return d, explain(s.st.UpdateDepartment(ctx, d), "Tên phòng đã được dùng.", "")
}

// Delete removes a department that has no people.
func (s Departments) Delete(ctx context.Context, id int64) error {
	return explain(s.st.DeleteDepartment(ctx, id), "", "Phòng còn nhân sự: chuyển hoặc xóa họ trước.")
}

// SuggestKey proposes a unique key from the initials of a department name, for example "Phòng Kế toán tổng hợp" gives KTTH.
func (s Departments) SuggestKey(ctx context.Context, name string) (string, error) {
	ds, err := s.st.Departments(ctx)
	if err != nil {
		return "", err
	}
	taken := make(map[string]bool, len(ds))
	for _, d := range ds {
		taken[d.Key] = true
	}
	return uniqueKey(baseKey(name), taken), nil
}

// baseKey takes the initials of the words of a name (3 to 4 letters), skipping a leading "Phòng" or "Ban".
func baseKey(name string) string {
	words := strings.FieldsFunc(strings.ToUpper(textfold.Fold(name)), func(r rune) bool { return !unicode.IsLetter(r) })
	if len(words) > 0 && (words[0] == "PHONG" || words[0] == "BAN") {
		words = words[1:]
	}
	switch {
	case len(words) == 0:
		return ""
	case len(words) == 1:
		return first(words[0], 4)
	}
	var b strings.Builder
	for _, w := range words {
		b.WriteByte(w[0])
	}
	key := first(b.String(), 4)
	if len(key) < 3 {
		key += first(words[0][1:], 3-len(key))
	}
	return key
}

func first(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}

// uniqueKey keeps key when it is free, otherwise replaces its last letter with A, B, C...
func uniqueKey(key string, taken map[string]bool) string {
	for c := 'A'; len(key) >= 3 && taken[key] && c <= 'Z'; c++ {
		key = key[:3] + string(c)
	}
	return key
}

// unitKey is what makes two spellings of a department the same: no case, no accents, no leading "Phòng" or "Ban".
func unitKey(name string) string {
	words := strings.Fields(textfold.Fold(name))
	if len(words) > 1 && (words[0] == "phong" || words[0] == "ban") {
		words = words[1:]
	}
	return strings.Join(words, " ")
}

// EnsureNamed adds a department for every name that matches none, with the default rest days (Sunday), and returns the
// names it added. A name that matches an existing department by unitKey is left alone.
func (s Departments) EnsureNamed(ctx context.Context, names []string) ([]string, error) {
	ds, err := s.st.Departments(ctx)
	if err != nil {
		return nil, err
	}
	known := make(map[string]bool, len(ds))
	for _, d := range ds {
		known[unitKey(d.Name)] = true
	}
	var created []string
	for _, n := range names {
		name := strings.TrimSpace(n)
		if name == "" || known[unitKey(name)] {
			continue
		}
		key, err := s.SuggestKey(ctx, name)
		if err != nil {
			return created, err
		}
		key = fitKey(key)
		if _, err := s.Create(ctx, DepartmentInput{Name: name, Key: key, SunOff: true}); err != nil {
			return created, err
		}
		known[unitKey(name)] = true
		created = append(created, name)
	}
	return created, nil
}

// fitKey makes a suggested key usable without asking: at least three letters, padded with X.
func fitKey(key string) string {
	for len(key) < 3 {
		key += "X"
	}
	return key
}
