// Package journal wraps the repository so that everything a person does to the data is written to the activity
// log: adding, changing and removing people, departments, holidays and rules, importing and removing files,
// resets, restores and backups. The services work on the wrapper exactly as on the repository, so no change can
// slip past the log.
package journal

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/jooservices/ot-manager/internal/store"
)

// Actions and entities as stored in the log; the screens give them their Vietnamese names.
const (
	Create   = "create"
	Update   = "update"
	Delete   = "delete"
	Import   = "import"
	Reset    = "reset"
	Seed     = "seed"
	Backup   = "backup"
	Restore  = "restore"
	Approve  = "approve"
	Withdraw = "withdraw"

	Employee   = "employee"
	Department = "department"
	Holiday    = "holiday"
	Rules      = "rules"
	Overtime   = "ot"
	Attendance = "bcc"
	Data       = "data"
	Approval   = "approval"
)

const rulesKey = "rules"

// Store is the repository with a log of every change.
type Store struct{ *store.Store }

// New wraps a repository.
func New(st *store.Store) Store { return Store{st} }

// Note writes one entry. before and after are the data around the change, or nil.
func (s Store) Note(ctx context.Context, action, entity, subject, summary string, before, after any) error {
	return s.Log(ctx, store.LogEntry{Action: action, Entity: entity, Subject: subject, Summary: summary, Detail: detail(before, after)})
}

// detail encodes the data before and after a change; json.Marshal cannot fail on the plain structs used here.
func detail(before, after any) string {
	if before == nil && after == nil {
		return ""
	}
	data, _ := json.Marshal(map[string]any{"before": before, "after": after})
	return string(data)
}

// changes collects "label: old → new" for every value that differs.
type changes []string

func (c *changes) text(label, old, now string) {
	if old != now {
		*c = append(*c, fmt.Sprintf("%s: %s → %s", label, orEmpty(old), orEmpty(now)))
	}
}

func (c *changes) number(label string, old, now int64) {
	c.text(label, fmt.Sprint(old), fmt.Sprint(now))
}

func (c *changes) flag(label string, old, now bool) {
	c.text(label, yesNo(old), yesNo(now))
}

func (c changes) String() string {
	if len(c) == 0 {
		return "không có giá trị nào đổi"
	}
	return strings.Join(c, "; ")
}

func orEmpty(v string) string {
	if v == "" {
		return "(trống)"
	}
	return v
}

func yesNo(v bool) string {
	if v {
		return "có"
	}
	return "không"
}

// vnDay writes an ISO day as dd/mm/yyyy; anything else is kept as it is.
func vnDay(iso string) string {
	p := strings.Split(iso, "-")
	if len(p) != 3 {
		return iso
	}
	return p[2] + "/" + p[1] + "/" + p[0]
}

// kindName is how a file is called in the messages.
func kindName(k store.Kind) string {
	if k == store.KindOvertime {
		return "Duyệt OT"
	}
	return "Chấm công"
}
