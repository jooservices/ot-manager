package httpapi

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/jooservices/ot-manager/internal/backup"
	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/maintenance"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

func header(kind store.Kind) []any {
	cols := fileimport.Columns(kind)
	out := make([]any, len(cols))
	for i, c := range cols {
		out[i] = c
	}
	return out
}

func otRow(name string) []any {
	r := make([]any, 15)
	r[fileimport.OTName], r[fileimport.OTStatus], r[fileimport.OTDate] = name, fileimport.Approved, 46204.0
	r[fileimport.OTStart], r[fileimport.OTEnd] = 0.75, 0.875
	return r
}

func upload(name string, rows ...[]any) importInput {
	return importInput{Name: name, Rows: append([][]any{header(store.KindOvertime)}, rows...)}
}

func TestBootstrapOfAnEmptyApplication(t *testing.T) {
	e := newEnv(t)
	b := decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil))
	testkit.Eq(t, "version", b.Version, "test")
	testkit.Eq(t, "files", [2]bool{b.Files["ot"].Loaded, b.Files["bcc"].Loaded}, [2]bool{false, false})
	testkit.Eq(t, "columns", [2]int{len(b.Columns["ot"]), len(b.Columns["bcc"])}, [2]int{15, 54})
	testkit.Eq(t, "rules", b.Rules.StandardHours, 200.0)
}

func TestBootstrapFailsWhenAnyReadFails(t *testing.T) {
	for _, name := range []string{"departments", "employees", "employees2", "holidays", "settings", "months", "fileinfo", "rowcount", "monthsof"} {
		e := newEnv(t)
		if name == "rowcount" || name == "monthsof" {
			testkit.NoError(t, e.st.ReplaceFile(ctx, store.KindOvertime, "ot.xls", nil))
		}
		e.f.fail[strings.TrimSuffix(name, "2")] = 1 + strings.Count(name, "2")
		testkit.Eq(t, name, e.status("GET", "/api/bootstrap", nil), http.StatusInternalServerError)
	}
}

func TestAFileCanBeImportedReadAndCleared(t *testing.T) {
	e := newEnv(t)
	res := decode[importResult](t, e.call("POST", "/api/files/ot", upload("ot.xls", otRow("Đặng Thu Hoa"))))
	testkit.Eq(t, "stored", [2]any{res.Stored, res.Count}, [2]any{true, 1})
	testkit.Eq(t, "no problems", len(res.Errors), 0)
	b := decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil))
	testkit.Eq(t, "state", [3]any{b.Files["ot"].Loaded, b.Files["ot"].Name, b.Files["ot"].Rows}, [3]any{true, "ot.xls", 1})
	testkit.Eq(t, "months", len(b.Months), 1)
	rows := decode[fileRows](t, e.call("GET", "/api/data/ot?month=202607", nil))
	testkit.Eq(t, "rows", len(rows.Rows), 1)
	testkit.Eq(t, "other month", len(decode[fileRows](t, e.call("GET", "/api/data/ot?month=202608", nil)).Rows), 0)
	testkit.Eq(t, "clear", e.status("DELETE", "/api/files/ot", nil), http.StatusNoContent)
	testkit.Eq(t, "cleared", len(decode[fileRows](t, e.call("GET", "/api/data/ot", nil)).Rows), 0)
}

func TestAFileWithErrorsIsReportedNotStored(t *testing.T) {
	e := newEnv(t)
	res := decode[importResult](t, e.call("POST", "/api/files/ot", upload("ot.xls", otRow(""))))
	testkit.Eq(t, "stored", res.Stored, false)
	contains(t, res.Errors[0], "thiếu Họ và Tên")
	testkit.Eq(t, "warnings are a list", res.Warnings != nil && res.Groups != nil, true)
}

func TestFileRoutesRefuseBadInput(t *testing.T) {
	e := newEnv(t)
	testkit.Eq(t, "unknown kind on import", e.status("POST", "/api/files/x", upload("a")), http.StatusNotFound)
	testkit.Eq(t, "bad body", e.status("POST", "/api/files/ot", "x"), http.StatusBadRequest)
	testkit.Eq(t, "unknown kind on clear", e.status("DELETE", "/api/files/x", nil), http.StatusNotFound)
	testkit.Eq(t, "unknown kind on data", e.status("GET", "/api/data/x", nil), http.StatusNotFound)
	testkit.Eq(t, "bad month", e.status("GET", "/api/data/ot?month=abc", nil), http.StatusBadRequest)
	testkit.Eq(t, "month out of range", e.status("GET", "/api/data/ot?month=202613", nil), http.StatusBadRequest)
	testkit.Eq(t, "month zero", e.status("GET", "/api/data/ot?month=202600", nil), http.StatusBadRequest)
	testkit.Eq(t, "month 0 means the latest", e.status("GET", "/api/calculation?month=0", nil), http.StatusOK)
	testkit.Eq(t, "year too old", e.status("GET", "/api/data/ot?month=100001", nil), http.StatusBadRequest)
	testkit.Eq(t, "month on calculation", e.status("GET", "/api/calculation?month=x", nil), http.StatusBadRequest)
	testkit.Eq(t, "month on export", e.status("GET", "/api/export?month=x", nil), http.StatusBadRequest)
}

func TestImportFailsWhenThePeopleCannotBeRead(t *testing.T) {
	e := newEnv(t)
	e.f.fail["employees"] = 1
	testkit.Eq(t, "import", e.status("POST", "/api/files/ot", upload("ot.xls", otRow("An"))), http.StatusInternalServerError)
	testkit.Eq(t, "logged", len(e.logs), 1)
}

func TestReadingRowsFailsWhenTheStoreFails(t *testing.T) {
	e := newEnv(t)
	e.f.fail["rows"] = 1
	testkit.Eq(t, "rows", e.status("GET", "/api/data/ot", nil), http.StatusInternalServerError)
}

func TestCorruptStoredRowsAreAnError(t *testing.T) {
	e := newEnv(t)
	testkit.NoError(t, e.st.ReplaceFile(ctx, store.KindOvertime, "ot.xls", []store.Row{{Month: 202607, Data: "not json"}}))
	testkit.Eq(t, "decode", e.status("GET", "/api/data/ot", nil), http.StatusInternalServerError)
}

func TestSampleCalculationAndExport(t *testing.T) {
	e := newEnv(t)
	e.seedAll()
	b := decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil))
	testkit.Eq(t, "sample loaded", [3]int{len(b.Departments), len(b.Employees), len(b.Months)}, [3]int{9, 45, 5})
	calc := e.call("GET", "/api/calculation?month=202611", nil)
	testkit.Eq(t, "calculation", calc.Code, http.StatusOK)
	testkit.Eq(t, "people", len(decode[map[string]any](t, calc)["summary"].([]any)), 45)
	xlsx := e.call("GET", "/api/export?month=202611", nil)
	testkit.Eq(t, "export", xlsx.Code, http.StatusOK)
	testkit.Eq(t, "zip signature", xlsx.Body.String()[:2], "PK")
	contains(t, xlsx.Header().Get("Content-Disposition"), "Tinh-OT-2026-11.xlsx")
	contains(t, xlsx.Header().Get("Content-Type"), "spreadsheetml")
}

func TestExportNeedsData(t *testing.T) {
	e := newEnv(t)
	w := e.call("GET", "/api/export", nil)
	testkit.Eq(t, "status", w.Code, http.StatusBadRequest)
	contains(t, e.errorMessage(w), "Chưa có dữ liệu")
}

func TestCalculationAndExportReportStoreFailures(t *testing.T) {
	e := newEnv(t)
	e.f.fail["employees"] = 1
	testkit.Eq(t, "calculation", e.status("GET", "/api/calculation", nil), http.StatusInternalServerError)
	testkit.Eq(t, "export", e.status("GET", "/api/export", nil), http.StatusInternalServerError)
}

func TestExportFailsWhenTheRulesCannotBeRead(t *testing.T) {
	e := newEnv(t)
	testkit.NoError(t, e.st.ReplaceFile(ctx, store.KindOvertime, "ot.xls", []store.Row{{Month: 202607, Data: "[]"}}))
	testkit.NoError(t, e.st.ReplaceFile(ctx, store.KindAttendance, "bcc.xls", []store.Row{{Month: 202607, Data: "[]"}}))
	e.f.fail["settings"] = 2
	testkit.Eq(t, "export", e.status("GET", "/api/export", nil), http.StatusInternalServerError)
}

func TestBackupAndRestore(t *testing.T) {
	e := newEnv(t)
	e.seedAll()
	backup := e.call("GET", "/api/backup", nil)
	testkit.Eq(t, "backup", backup.Code, http.StatusOK)
	testkit.Eq(t, "sqlite file", backup.Body.String()[:15], "SQLite format 3")
	contains(t, backup.Header().Get("Content-Disposition"), "ot-manager-20261130-0905.db")
	other := newEnv(t)
	testkit.Eq(t, "restore", other.status("POST", "/api/restore", backup.Body.Bytes()), http.StatusNoContent)
	testkit.Eq(t, "restored people", len(decode[bootstrap](t, other.call("GET", "/api/bootstrap", nil)).Employees), 45)
}

func TestRestoreRefusesAFileThatIsNotABackup(t *testing.T) {
	e := newEnv(t)
	w := e.call("POST", "/api/restore", "this is not a database")
	testkit.Eq(t, "status", w.Code, http.StatusBadRequest)
	contains(t, e.errorMessage(w), "File sao lưu không hợp lệ")
}

func TestRestoreRefusesABodyThatCannotBeRead(t *testing.T) {
	e := newEnv(t)
	r := httptest.NewRequest("POST", "/api/restore", errReader{})
	r.Host = "127.0.0.1:8080"
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, r)
	testkit.Eq(t, "status", w.Code, http.StatusBadRequest)
}

type errReader struct{}

func (errReader) Read([]byte) (int, error) { return 0, errBoom }

func TestBackupReportsAStoreFailure(t *testing.T) {
	e := newEnv(t)
	testkit.NoError(t, e.st.Close())
	testkit.Eq(t, "backup", e.status("GET", "/api/backup", nil), http.StatusInternalServerError)
}

func TestShutdownStopsTheApplicationAfterAnswering(t *testing.T) {
	e := newEnv(t)
	testkit.Eq(t, "status", e.status("POST", "/api/shutdown", nil), http.StatusNoContent)
	deadline := time.Now().Add(3 * time.Second)
	for !e.stopped.Load() && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	testkit.Eq(t, "stopped", e.stopped.Load(), true)
}

func TestHealthAndStaticPages(t *testing.T) {
	e := newEnv(t)
	testkit.Eq(t, "health", decode[map[string]string](t, e.call("GET", "/api/health", nil))["status"], "ok")
	page := e.call("GET", "/", nil)
	testkit.Eq(t, "static", strings.TrimSpace(page.Body.String()), "<html>ok</html>")
	testkit.Eq(t, "missing page", e.status("GET", "/nope.js", nil), http.StatusNotFound)
}

func TestOnlyThisMachineAndItsOwnPagesAreServed(t *testing.T) {
	e := newEnv(t)
	for _, host := range []string{"example.com", "evil.localhost.example", "192.168.1.5:8080"} {
		r := httptest.NewRequest("GET", "/api/health", nil)
		r.Host = host
		w := httptest.NewRecorder()
		e.h.ServeHTTP(w, r)
		testkit.Eq(t, host, w.Code, http.StatusForbidden)
	}
	for _, host := range []string{"localhost:8080", "localhost", "127.0.0.1:1", "[::1]:8080", "[::1]"} {
		r := httptest.NewRequest("GET", "/api/health", nil)
		r.Host = host
		w := httptest.NewRecorder()
		e.h.ServeHTTP(w, r)
		testkit.Eq(t, host, w.Code, http.StatusOK)
	}
}

func TestAPageOfAnotherSiteCannotChangeData(t *testing.T) {
	e := newEnv(t)
	r := httptest.NewRequest("POST", "/api/shutdown", nil)
	r.Host = "127.0.0.1:8080"
	r.Header.Set("Origin", "http://evil.example")
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, r)
	testkit.Eq(t, "cross-origin write", w.Code, http.StatusForbidden)
	r = httptest.NewRequest("GET", "/api/health", nil)
	r.Host = "127.0.0.1:8080"
	r.Header.Set("Origin", "http://evil.example")
	w = httptest.NewRecorder()
	e.h.ServeHTTP(w, r)
	testkit.Eq(t, "cross-origin read of a safe method", w.Code, http.StatusOK)
	r = httptest.NewRequest("POST", "/api/departments", strings.NewReader("{}"))
	r.Host = "127.0.0.1:8080"
	w = httptest.NewRecorder()
	e.h.ServeHTTP(w, r)
	testkit.Eq(t, "no origin (not a browser page)", w.Code, http.StatusBadRequest)
}

func TestNewFillsInTheClockAndTheLogger(t *testing.T) {
	h := New(Config{Web: nil})
	testkit.Eq(t, "handler", h != nil, true)
}

func TestAttendanceFilesAreImportedByTheirOwnKind(t *testing.T) {
	e := newEnv(t)
	rows := [][]any{header(store.KindAttendance)}
	res := decode[importResult](t, e.call("POST", "/api/files/bcc", importInput{Name: "bcc.xls", Rows: rows}))
	testkit.Eq(t, "stored", res.Stored, false)
	contains(t, res.Errors[0], "File không có dòng dữ liệu.")
}

func TestStatusOfMapsEveryKindOfError(t *testing.T) {
	for err, want := range map[error]int{store.ErrConflict: http.StatusConflict, store.ErrInUse: http.StatusConflict, store.ErrNotFound: http.StatusNotFound, errBoom: http.StatusInternalServerError} {
		status, _ := statusOf(err)
		testkit.Eq(t, err.Error(), status, want)
	}
}

func TestAHeadRequestIsSafeToo(t *testing.T) {
	r := httptest.NewRequest("HEAD", "/", nil)
	r.Host = "127.0.0.1:8080"
	r.Header.Set("Origin", "http://evil.example")
	w := httptest.NewRecorder()
	newEnv(t).h.ServeHTTP(w, r)
	testkit.Eq(t, "head", w.Code, http.StatusOK)
}

func TestARequestTheBrowserAbandonedIsNotAnError(t *testing.T) {
	e := newEnv(t)
	c, cancel := context.WithCancel(context.Background())
	cancel()
	r := httptest.NewRequest("GET", "/api/calculation", nil).WithContext(c)
	r.Host = "127.0.0.1:8080"
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, r)
	testkit.Eq(t, "nothing logged", len(e.logs), 0)
	testkit.Eq(t, "nothing written", w.Body.Len(), 0)
}

func TestSampleDataResetAndState(t *testing.T) {
	e := newEnv(t)
	testkit.NoError(t, directory.NewHolidays(e.st).EnsureDefaults(ctx))
	testkit.Eq(t, "fresh", decode[maintenance.State](t, e.call("GET", "/api/state", nil)), maintenance.State{Empty: true})
	e.seedAll()
	testkit.Eq(t, "seeded", decode[maintenance.State](t, e.call("GET", "/api/state", nil)), maintenance.State{Pristine: true})
	testkit.Eq(t, "changed", e.status("POST", "/api/holidays", holidayInput{Day: "2026-12-25", Name: "x"}), http.StatusOK)
	testkit.Eq(t, "not pristine", decode[maintenance.State](t, e.call("GET", "/api/state", nil)), maintenance.State{})
	testkit.Eq(t, "reset", e.status("POST", "/api/reset", nil), http.StatusNoContent)
	testkit.Eq(t, "empty again", decode[maintenance.State](t, e.call("GET", "/api/state", nil)), maintenance.State{Empty: true})
}

func TestSeedingErrorsAreMapped(t *testing.T) {
	e := newEnv(t)
	testkit.Eq(t, "unknown part", e.status("POST", "/api/seed/other", nil), http.StatusNotFound)
	w := e.call("POST", "/api/seed/employees", nil)
	testkit.Eq(t, "people before departments", w.Code, http.StatusBadRequest)
	contains(t, e.errorMessage(w), "phòng ban mẫu")
	e.f.fail["employees"] = 1
	testkit.Eq(t, "state fails", e.status("GET", "/api/state", nil), http.StatusInternalServerError)
	testkit.Eq(t, "reset fails", e.status("POST", "/api/reset", nil), http.StatusNoContent)
}

func TestImportingAnOvertimeFileReportsAndStoresTheDepartmentsItCreated(t *testing.T) {
	e := newEnv(t)
	r := otRow("Đặng Thu Hoa")
	r[fileimport.OTUnit] = "Bảo trì"
	res := decode[importResult](t, e.call("POST", "/api/files/ot", upload("ot.xls", r)))
	testkit.Eq(t, "created", strings.Join(res.Created, ","), "Bảo trì")
	b := decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil))
	testkit.Eq(t, "departments", len(b.Departments), 1)
}

func TestTheActivityLogIsServedNewestFirst(t *testing.T) {
	e := newEnv(t)
	testkit.NoError(t, e.st.Log(ctx, store.LogEntry{Action: "create", Entity: "employee", Subject: "An", Summary: "Thêm An"}))
	testkit.NoError(t, e.st.Log(ctx, store.LogEntry{Action: "delete", Entity: "employee", Subject: "An", Summary: "Xóa An"}))
	res := decode[struct{ Entries []store.LogEntry }](t, e.call("GET", "/api/log", nil))
	testkit.Eq(t, "entries", [2]any{len(res.Entries), res.Entries[0].Action}, [2]any{2, "delete"})
	testkit.NoError(t, e.st.Close())
	testkit.Eq(t, "unreadable", e.status("GET", "/api/log", nil), http.StatusInternalServerError)
}

func TestImportsAddUpAndAConflictIsShownAndSettledFromThePage(t *testing.T) {
	e := newEnv(t)
	first := decode[importResult](t, e.call("POST", "/api/files/ot", upload("a.xls", otRow("An"))))
	testkit.Eq(t, "first", [3]int{first.Added, first.Existing, first.Conflicts}, [3]int{1, 0, 0})
	changed := otRow("An")
	changed[fileimport.OTEnd] = 0.9
	second := decode[importResult](t, e.call("POST", "/api/files/ot", upload("b.xls", changed, otRow("Bình"))))
	testkit.Eq(t, "second", [3]int{second.Added, second.Existing, second.Conflicts}, [3]int{1, 0, 1})
	rows := decode[fileRows](t, e.call("GET", "/api/data/ot", nil))
	testkit.Eq(t, "two rows, one marked", [3]int{len(rows.Rows), len(rows.Conflicts), len(rows.Conflicts[0].Offered)}, [3]int{2, 1, 15})
	testkit.Eq(t, "which row", rows.Conflicts[0].Index, 0)
	id := rows.Conflicts[0].ID
	path := "/api/data/ot/" + strconv.FormatInt(id, 10) + "/resolve"
	testkit.Eq(t, "bad body", e.status("POST", path, "nope"), http.StatusBadRequest)
	testkit.Eq(t, "bad kind", e.status("POST", "/api/data/zzz/1/resolve", resolveInput{}), http.StatusNotFound)
	testkit.Eq(t, "bad id", e.status("POST", "/api/data/ot/x/resolve", resolveInput{}), http.StatusNotFound)
	testkit.Eq(t, "take the file's row", e.status("POST", path, resolveInput{UseFile: true}), http.StatusNoContent)
	testkit.Eq(t, "nothing left to decide", e.status("POST", path, resolveInput{UseFile: true}), http.StatusBadRequest)
	after := decode[fileRows](t, e.call("GET", "/api/data/ot", nil))
	testkit.Eq(t, "taken", [2]any{after.Rows[0][fileimport.OTEnd], len(after.Conflicts)}, [2]any{0.9, 0})
}

func TestACorruptOfferIsAnError(t *testing.T) {
	e := newEnv(t)
	testkit.NoError(t, e.st.AddRows(ctx, store.KindOvertime, "a", "", []store.Row{{Month: 202607, Data: "[1]"}}, nil))
	id := testkit.Must(e.st.Rows(ctx, store.KindOvertime, 0)).At(t)[0].ID
	testkit.NoError(t, e.st.AddRows(ctx, store.KindOvertime, "b", "", nil, map[int64]string{id: "nope"}))
	testkit.Eq(t, "decode", e.status("GET", "/api/data/ot", nil), http.StatusInternalServerError)
}

func TestRowsCanBeRemovedBySelectionOrByTheLastImport(t *testing.T) {
	e := newEnv(t)
	decode[importResult](t, e.call("POST", "/api/files/ot", upload("a.xls", otRow("An"))))
	decode[importResult](t, e.call("POST", "/api/files/ot", upload("b.xls", otRow("Bình"), otRow("Chi"))))
	rows := decode[fileRows](t, e.call("GET", "/api/data/ot", nil))
	testkit.Eq(t, "shape", [3]int{len(rows.IDs), len(rows.BatchIDs), len(rows.Batches)}, [3]int{3, 3, 2})
	testkit.Eq(t, "the batches", [2]any{rows.Batches[1].Name, rows.Batches[1].Rows}, [2]any{"b.xls", 2})
	testkit.Eq(t, "each row knows its import", rows.BatchIDs[2], rows.Batches[1].ID)
	undone := decode[map[string]int](t, e.call("POST", "/api/data/ot/undo", nil))
	testkit.Eq(t, "undone", undone["deleted"], 2)
	testkit.Eq(t, "bad kind", e.status("POST", "/api/data/zzz/undo", nil), http.StatusNotFound)
	rows = decode[fileRows](t, e.call("GET", "/api/data/ot", nil))
	deleted := decode[map[string]int](t, e.call("DELETE", "/api/data/ot/rows", deleteInput{IDs: rows.IDs}))
	testkit.Eq(t, "selected", deleted["deleted"], 1)
	testkit.Eq(t, "nothing selected", e.status("DELETE", "/api/data/ot/rows", deleteInput{}), http.StatusBadRequest)
	testkit.Eq(t, "bad body", e.status("DELETE", "/api/data/ot/rows", "x"), http.StatusBadRequest)
	testkit.Eq(t, "bad kind for rows", e.status("DELETE", "/api/data/zzz/rows", deleteInput{IDs: []int64{1}}), http.StatusNotFound)
	testkit.Eq(t, "nothing left to undo", e.status("POST", "/api/data/ot/undo", nil), http.StatusBadRequest)
	e.f.fail["batches"] = 1
	testkit.Eq(t, "batches unreadable", e.status("GET", "/api/data/ot", nil), http.StatusInternalServerError)
}

func TestARowCanBeEditedFromThePage(t *testing.T) {
	e := newEnv(t)
	decode[importResult](t, e.call("POST", "/api/files/ot", upload("a.xls", otRow("An"))))
	rows := decode[fileRows](t, e.call("GET", "/api/data/ot", nil))
	id := strconv.FormatInt(rows.IDs[0], 10)
	cells := otRow("An")
	cells[fileimport.OTEnd] = 0.9
	testkit.Eq(t, "edited", e.status("PUT", "/api/data/ot/"+id, editInput{Cells: cells}), http.StatusNoContent)
	cells[fileimport.OTStart] = "x"
	testkit.Eq(t, "refused", e.status("PUT", "/api/data/ot/"+id, editInput{Cells: cells}), http.StatusBadRequest)
	testkit.Eq(t, "bad body", e.status("PUT", "/api/data/ot/"+id, "x"), http.StatusBadRequest)
	testkit.Eq(t, "bad id", e.status("PUT", "/api/data/ot/x", editInput{}), http.StatusNotFound)
	testkit.Eq(t, "bad kind", e.status("PUT", "/api/data/zzz/1", editInput{}), http.StatusNotFound)
}

func TestTheSameFileIsNotImportedTwiceFromThePage(t *testing.T) {
	e := newEnv(t)
	in := upload("a.xls", otRow("An"))
	in.Hash = "abc"
	first := decode[importResult](t, e.call("POST", "/api/files/ot", in))
	testkit.Eq(t, "first", [2]any{first.Added, first.SameAs}, [2]any{1, ""})
	again := decode[importResult](t, e.call("POST", "/api/files/ot", in))
	testkit.Eq(t, "again", [3]any{again.SameAs, again.SameAt != "", again.Added}, [3]any{"a.xls", true, 0})
}

func TestARemovalCanBeUndoneFromThePage(t *testing.T) {
	e := newEnv(t)
	decode[importResult](t, e.call("POST", "/api/files/ot", upload("a.xls", otRow("An"), otRow("Bình"))))
	rows := decode[fileRows](t, e.call("GET", "/api/data/ot", nil))
	e.call("DELETE", "/api/data/ot/rows", deleteInput{IDs: rows.IDs[:1]})
	back := decode[map[string]int](t, e.call("POST", "/api/data/ot/undelete", nil))
	testkit.Eq(t, "restored", back["restored"], 1)
	testkit.Eq(t, "nothing more", e.status("POST", "/api/data/ot/undelete", nil), http.StatusBadRequest)
	testkit.Eq(t, "bad kind", e.status("POST", "/api/data/zzz/undelete", nil), http.StatusNotFound)
}

func TestManyPeopleCanBeAddedAtOnce(t *testing.T) {
	e := newEnv(t)
	dept := decode[store.Department](t, e.call("POST", "/api/departments", map[string]any{"name": "Bảo trì", "key": "BTR"}))
	res := decode[struct {
		Created int
		Skipped []skippedPerson
	}](t, e.call("POST", "/api/employees/bulk", map[string]any{"items": []bulkPerson{{Name: "An", DeptID: dept.ID}, {Name: "AN", DeptID: dept.ID}, {Name: "Bình"}}}))
	testkit.Eq(t, "created", res.Created, 2)
	testkit.Eq(t, "the duplicate is named", [2]any{len(res.Skipped), res.Skipped[0].Name}, [2]any{1, "AN"})
	testkit.Eq(t, "bad body", e.status("POST", "/api/employees/bulk", "x"), http.StatusBadRequest)
	e.f.fail["employees"] = 1
	testkit.Eq(t, "store failure", e.status("POST", "/api/employees/bulk", map[string]any{"items": []bulkPerson{{Name: "Chi"}}}), http.StatusInternalServerError)
}

func TestTheMonthsOfEachFileAreReported(t *testing.T) {
	e := newEnv(t)
	decode[importResult](t, e.call("POST", "/api/files/ot", upload("a.xls", otRow("An"))))
	b := decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil))
	testkit.Eq(t, "ot", [2]int{len(b.Files["ot"].Months), b.Files["ot"].Months[0]}, [2]int{1, 202607})
	testkit.Eq(t, "bcc", len(b.Files["bcc"].Months), 0)
}

func TestOneImportCanBeRemovedAndTheBackupsAreListed(t *testing.T) {
	e := newEnv(t)
	decode[importResult](t, e.call("POST", "/api/files/ot", upload("a.xls", otRow("An"))))
	decode[importResult](t, e.call("POST", "/api/files/ot", upload("b.xls", otRow("Bình"))))
	rows := decode[fileRows](t, e.call("GET", "/api/data/ot", nil))
	gone := decode[map[string]int](t, e.call("DELETE", "/api/data/ot/batches/"+strconv.FormatInt(rows.Batches[0].ID, 10), nil))
	testkit.Eq(t, "the older import goes", gone["deleted"], 1)
	testkit.Eq(t, "bad kind", e.status("DELETE", "/api/data/zzz/batches/1", nil), http.StatusNotFound)
	testkit.Eq(t, "bad id", e.status("DELETE", "/api/data/ot/batches/x", nil), http.StatusNotFound)
	e.backupDir, e.backups = "/data/backups", []backup.Info{{Name: "ot-manager-20261130-090000.db", Size: 12}}
	got := decode[map[string]any](t, e.call("GET", "/api/backups", nil))
	testkit.Eq(t, "dir", got["dir"], "/data/backups")
	e.backupErr = errors.New("unreadable")
	testkit.Eq(t, "failure", e.status("GET", "/api/backups", nil), http.StatusInternalServerError)
}

func TestAnExportCanBeNarrowedToTheEmployeesThatWereFiltered(t *testing.T) {
	e := newEnv(t)
	e.seedAll()
	all := e.call("GET", "/api/export?month=202611", nil).Body.Len()
	one := e.call("GET", "/api/export?month=202611&emp=1", nil)
	testkit.Eq(t, "status", one.Code, http.StatusOK)
	testkit.Eq(t, "smaller than everyone", one.Body.Len() < all, true)
	none := e.call("GET", "/api/export?month=202611&emp=", nil)
	testkit.Eq(t, "nobody is still a workbook", none.Code, http.StatusOK)
	testkit.Eq(t, "bad ids are ignored", e.call("GET", "/api/export?month=202611&emp=x,1", nil).Code, http.StatusOK)
}
