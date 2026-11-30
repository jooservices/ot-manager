package httpapi

import (
	"context"
	"errors"
	"net/http"
	"testing"

	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/journal"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

// approverFake is the journal with a failure that a test can switch on.
type approverFake struct {
	journal.Store
	err error
}

func (a *approverFake) Approve(ctx context.Context, x store.Approval, text string) error {
	if a.err != nil {
		return a.err
	}
	return a.Store.Approve(ctx, x, text)
}

func (a *approverFake) Withdraw(ctx context.Context, id int64, text string) error {
	if a.err != nil {
		return a.err
	}
	return a.Store.Withdraw(ctx, id, text)
}

// unclockedRow stores one registration of a known person, marked as worked without clocking, and returns its row.
func unclockedRow(t *testing.T, e *env) int64 {
	t.Helper()
	d := testkit.Must(e.st.CreateDepartment(ctx, store.Department{Key: "BTR", Name: "Bảo trì", SunOff: true})).At(t)
	testkit.Must(e.st.CreateEmployee(ctx, store.Employee{Code: "BTR001", Name: "An", DeptID: d, Salary: 20_000_000})).At(t)
	row := otRow("An")
	row[fileimport.OTNoClock] = "x"
	decode[importResult](t, e.call("POST", "/api/files/ot", upload("a.xls", row)))
	return decode[fileRows](t, e.call("GET", "/api/data/ot", nil)).IDs[0]
}

func logged(t *testing.T, e *env) []string {
	t.Helper()
	var out []string
	for _, l := range decode[struct{ Entries []store.LogEntry }](t, e.call("GET", "/api/log", nil)).Entries {
		if l.Entity == journal.Approval {
			out = append(out, l.Action+": "+l.Summary)
		}
	}
	return out
}

func TestApprovingAndWithdrawingAreLoggedAndRepeatingThemIsNot(t *testing.T) {
	e := newEnv(t)
	id := unclockedRow(t, e)
	testkit.Eq(t, "approve", e.status("POST", "/api/approvals", approvalInput{RowID: id, Approved: true}), http.StatusNoContent)
	testkit.Eq(t, "again", e.status("POST", "/api/approvals", approvalInput{RowID: id, Approved: true}), http.StatusNoContent)
	got := logged(t, e)
	testkit.Eq(t, "one entry", len(got), 1)
	testkit.Eq(t, "what it says", got[0], "approve: Duyệt OT không chấm công: An, 01/07/2026, 18:00–21:00 (3,00 giờ, 450.000 đ).")
	testkit.Eq(t, "withdraw", e.status("POST", "/api/approvals", approvalInput{RowID: id}), http.StatusNoContent)
	testkit.Eq(t, "withdraw again", e.status("POST", "/api/approvals", approvalInput{RowID: id}), http.StatusNoContent)
	got = logged(t, e)
	testkit.Eq(t, "two entries", len(got), 2)
	testkit.Eq(t, "withdrawal", got[0][:9], "withdraw:")
}

func TestApprovalRefusesWhatCannotBeApprovedAndReportsFailures(t *testing.T) {
	e := newEnv(t)
	id := unclockedRow(t, e)
	testkit.Eq(t, "no such row", e.status("POST", "/api/approvals", approvalInput{RowID: id + 99, Approved: true}), http.StatusBadRequest)
	testkit.Eq(t, "bad body", e.status("POST", "/api/approvals", "x"), http.StatusBadRequest)
	e.appr.err = errors.New("disk full")
	testkit.Eq(t, "approve fails", e.status("POST", "/api/approvals", approvalInput{RowID: id, Approved: true}), http.StatusInternalServerError)
	e.appr.err = nil
	testkit.Eq(t, "approve", e.status("POST", "/api/approvals", approvalInput{RowID: id, Approved: true}), http.StatusNoContent)
	e.appr.err = errors.New("disk full")
	testkit.Eq(t, "withdraw fails", e.status("POST", "/api/approvals", approvalInput{RowID: id}), http.StatusInternalServerError)
}

func TestNumbersAreWrittenTheVietnameseWay(t *testing.T) {
	testkit.Eq(t, "hours", vnHours(90), "1,50")
	testkit.Eq(t, "money", [4]string{vnMoney(0), vnMoney(999), vnMoney(1000), vnMoney(1234567)}, [4]string{"0", "999", "1.000", "1.234.567"})
	testkit.Eq(t, "negative", [2]string{vnMoney(-12345), vnMoney(-123)}, [2]string{"-12.345", "-123"})
}
