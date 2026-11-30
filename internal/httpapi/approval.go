package httpapi

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/jooservices/ot-manager/internal/store"
)

// Approver records the approval of overtime without clocking and its withdrawal, each with an entry in the log.
type Approver interface {
	Approve(ctx context.Context, a store.Approval, text string) error
	Withdraw(ctx context.Context, rowID int64, text string) error
}

type approvalInput struct {
	RowID    int64 `json:"rowId"`
	Approved bool  `json:"approved"`
}

// approval approves or withdraws the part without attendance of one registration. Asking for the state it is
// already in changes nothing and logs nothing.
func (a *api) approval(r *http.Request) (any, error) {
	in, err := body[approvalInput](r)
	if err != nil {
		return nil, err
	}
	info, err := a.Calculation.UnclockedOf(r.Context(), in.RowID)
	if err != nil || info.Approved == in.Approved {
		return nil, err
	}
	what := fmt.Sprintf("%s (%s giờ, %s đ)", info.Label, vnHours(info.Minutes), vnMoney(info.Money))
	if in.Approved {
		return nil, a.Approver.Approve(r.Context(), store.Approval{RowID: in.RowID, Span: info.Span, At: a.Now().Format(time.RFC3339)}, "Duyệt OT không chấm công: "+what+".")
	}
	return nil, a.Approver.Withdraw(r.Context(), in.RowID, "Bỏ duyệt OT không chấm công: "+what+".")
}

// vnHours writes minutes as hours with two decimals and a decimal comma.
func vnHours(minutes int) string {
	return strings.Replace(fmt.Sprintf("%.2f", float64(minutes)/60), ".", ",", 1)
}

// vnMoney writes an amount with a point between the thousands.
func vnMoney(n int64) string {
	digits := fmt.Sprint(n)
	var out []byte
	for i := range digits {
		if i > 0 && (len(digits)-i)%3 == 0 && digits[i-1] != '-' {
			out = append(out, '.')
		}
		out = append(out, digits[i])
	}
	return string(out)
}
