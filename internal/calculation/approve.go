package calculation

import (
	"context"
	"fmt"
	"strconv"
	"strings"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/overtime"
)

// spanOf names the part of a registration that has no attendance, so that an approval says exactly what it approved.
func spanOf(parts []overtime.Window) string {
	text := make([]string, len(parts))
	for i, w := range parts {
		text[i] = strconv.FormatInt(int64(w.Start), 10) + "-" + strconv.FormatInt(int64(w.End), 10)
	}
	return strings.Join(text, ";")
}

// applyApprovals approves the parts without attendance whose approval is still about the same part, and
// calculates again with them paid. An approval of a part that has changed since is set aside as stale.
func (p *prepared) applyApprovals(approved map[int64]string, res overtime.Result) overtime.Result {
	changed := false
	for i, r := range p.regs {
		span, ok := approved[r.rowID]
		if !ok {
			continue
		}
		if spanOf(res.Registrations[i].Unclocked) == span {
			p.input.Registrations[i].NoClockApproved, changed = true, true
		} else {
			p.stale[i] = true
		}
	}
	if !changed {
		return res
	}
	return overtime.Calculate(p.input)
}

// Unclocked describes the part of a registration that has no attendance, for approving or withdrawing it.
type Unclocked struct {
	Span     string // names the part, recorded with the approval
	Label    string // who, which day, which hours
	Approved bool
	Minutes  int
	Money    int64
}

// UnclockedOf describes the part of the registration at row rowID of the OT file that has no attendance.
func (s Service) UnclockedOf(ctx context.Context, rowID int64) (Unclocked, error) {
	p, res, ok, err := s.run(ctx)
	if err != nil {
		return Unclocked{}, err
	}
	if ok {
		for i, r := range p.regs {
			if r.rowID == rowID && r.noClock && len(res.Registrations[i].Unclocked) > 0 {
				return p.unclockedInfo(r, res.Registrations[i]), nil
			}
		}
	}
	return Unclocked{}, directory.ValidationError("Đơn này không có phần nào thiếu chấm công để duyệt.")
}

func (p *prepared) unclockedInfo(r registration, res overtime.RegResult) Unclocked {
	hours := make([]string, len(res.Unclocked))
	for i, w := range res.Unclocked {
		hours[i] = clock(w.Start) + "–" + clock(w.End)
	}
	day := isoDay(r.day)
	return Unclocked{
		Span: spanOf(res.Unclocked), Approved: res.UnclockedPaid, Minutes: res.UnclockedMinutes, Money: res.UnclockedMoney,
		Label: fmt.Sprintf("%s, %s/%s/%s, %s", r.name, day[8:], day[5:7], day[:4], strings.Join(hours, ", ")),
	}
}

// Approved is the report as an Excel export carries it: only what is paid. A registration whose part without
// attendance waits for approval is left out when nothing else of it is paid, and otherwise shows only what is paid.
func (r Report) Approved() Report {
	out := r
	out.Details = make([]DetailRow, 0, len(r.Details))
	for _, d := range r.Details {
		waiting := len(d.Unclocked) > 0 && !d.UnclockedPaid
		switch {
		case waiting && d.Minutes == 0:
			continue
		case waiting:
			d.Unclocked, d.UnclockedMinutes, d.UnclockedMoney, d.UnclockedTaxMoney = nil, 0, 0, 0
			d.Note = "Thực tế ít hơn giờ duyệt"
		}
		out.Details = append(out.Details, d)
	}
	return out
}
