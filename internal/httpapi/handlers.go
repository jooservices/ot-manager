package httpapi

import (
	"net/http"
	"time"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/export"
	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/store"
)

func (a *api) health(*http.Request) (any, error) {
	return map[string]string{"status": "ok", "version": a.Version}, nil
}

// fileState says whether a file is loaded and how big it is.
type fileState struct {
	Loaded bool   `json:"loaded"`
	Name   string `json:"name"`
	Rows   int    `json:"rows"`
	Months []int  `json:"months"` // the months the rows are of, so that the two files can be compared
}

// bootstrap is everything the screens need at start and after every change.
type bootstrap struct {
	Departments []directory.DepartmentView `json:"departments"`
	Employees   []store.Employee           `json:"employees"`
	Holidays    []store.Holiday            `json:"holidays"`
	Rules       rules.Settings             `json:"rules"`
	Files       map[string]fileState       `json:"files"`
	Months      []int                      `json:"months"`
	Columns     map[string][]string        `json:"columns"`
	Version     string                     `json:"version"`
	Quiz        bool                       `json:"quiz"` // whether questions are asked now and then
}

func (a *api) bootstrap(r *http.Request) (any, error) {
	ctx := r.Context()
	out := bootstrap{Version: a.Version, Columns: map[string][]string{
		"ot": fileimport.Columns(store.KindOvertime), "bcc": fileimport.Columns(store.KindAttendance),
	}}
	var err error
	if out.Departments, err = a.Departments.List(ctx); err != nil {
		return nil, err
	}
	if out.Employees, err = a.Employees.List(ctx); err != nil {
		return nil, err
	}
	if out.Holidays, err = a.Holidays.List(ctx); err != nil {
		return nil, err
	}
	if out.Rules, err = a.Rules.Get(ctx); err != nil {
		return nil, err
	}
	if out.Quiz, err = a.Quiz.Enabled(ctx); err != nil {
		return nil, err
	}
	if out.Months, err = a.Data.Months(ctx); err != nil {
		return nil, err
	}
	if out.Files, err = a.files(r); err != nil {
		return nil, err
	}
	return out, nil
}

// files reports the state of both files.
func (a *api) files(r *http.Request) (map[string]fileState, error) {
	out := map[string]fileState{}
	for key, kind := range map[string]store.Kind{"ot": store.KindOvertime, "bcc": store.KindAttendance} {
		state, err := a.fileState(r, kind)
		if err != nil {
			return nil, err
		}
		out[key] = state
	}
	return out, nil
}

func (a *api) fileState(r *http.Request, kind store.Kind) (fileState, error) {
	f, err := a.Data.FileInfo(r.Context(), kind)
	if err != nil {
		if errIsNotFound(err) {
			return fileState{}, nil
		}
		return fileState{}, err
	}
	rows, err := a.Data.RowCount(r.Context(), kind)
	if err != nil {
		return fileState{}, err
	}
	months, err := a.Data.MonthsOf(r.Context(), kind)
	return fileState{Loaded: true, Name: f.Name, Rows: rows, Months: months}, err
}

func (a *api) suggestKey(r *http.Request) (any, error) {
	key, err := a.Departments.SuggestKey(r.Context(), r.URL.Query().Get("name"))
	return map[string]string{"key": key}, err
}

func (a *api) createDepartment(r *http.Request) (any, error) {
	in, err := body[directory.DepartmentInput](r)
	if err != nil {
		return nil, err
	}
	return a.Departments.Create(r.Context(), in)
}

func (a *api) updateDepartment(r *http.Request) (any, error) {
	id, err := pathID(r)
	if err != nil {
		return nil, err
	}
	in, err := body[directory.DepartmentInput](r)
	if err != nil {
		return nil, err
	}
	return a.Departments.Update(r.Context(), id, in)
}

func (a *api) deleteDepartment(r *http.Request) (any, error) {
	id, err := pathID(r)
	if err != nil {
		return nil, err
	}
	return nil, a.Departments.Delete(r.Context(), id)
}

func (a *api) createEmployee(r *http.Request) (any, error) {
	in, err := body[directory.EmployeeInput](r)
	if err != nil {
		return nil, err
	}
	return a.Employees.Create(r.Context(), in)
}

func (a *api) updateEmployee(r *http.Request) (any, error) {
	id, err := pathID(r)
	if err != nil {
		return nil, err
	}
	in, err := body[directory.EmployeeInput](r)
	if err != nil {
		return nil, err
	}
	return a.Employees.Update(r.Context(), id, in)
}

func (a *api) deleteEmployee(r *http.Request) (any, error) {
	id, err := pathID(r)
	if err != nil {
		return nil, err
	}
	return nil, a.Employees.Delete(r.Context(), id)
}

type holidayInput struct {
	Day  string `json:"day"`
	From string `json:"from"`
	To   string `json:"to"`
	Name string `json:"name"`
}

func (a *api) saveHoliday(r *http.Request) (any, error) {
	in, err := body[holidayInput](r)
	if err != nil {
		return nil, err
	}
	return a.Holidays.Save(r.Context(), in.Day, in.Name)
}

func (a *api) saveHolidayRange(r *http.Request) (any, error) {
	in, err := body[holidayInput](r)
	if err != nil {
		return nil, err
	}
	n, err := a.Holidays.SaveRange(r.Context(), in.From, in.To, in.Name)
	return map[string]int{"count": n}, err
}

func (a *api) deleteHoliday(r *http.Request) (any, error) {
	return nil, a.Holidays.Delete(r.Context(), r.PathValue("day"))
}

func (a *api) putRules(r *http.Request) (any, error) {
	in, err := body[rules.Settings](r)
	if err != nil {
		return nil, err
	}
	return in, a.Rules.Put(r.Context(), in)
}

// importResult is what the user sees after choosing a file.
type importResult struct {
	Stored    bool     `json:"stored"`
	Errors    []string `json:"errors"`
	Warnings  []string `json:"warnings"`
	Count     int      `json:"count"`
	Groups    []string `json:"groups"`
	Created   []string `json:"created"`
	Added     int      `json:"added"`
	Existing  int      `json:"existing"`
	Conflicts int      `json:"conflicts"`
	Blank     int      `json:"blank"`
	SameAs    string   `json:"sameAs"`
	SameAt    string   `json:"sameAt"`
}

type importInput struct {
	Name string  `json:"name"`
	Hash string  `json:"hash"` // SHA-256 of the file, in hex
	Rows [][]any `json:"rows"`
}

func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

func (a *api) importFile(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	in, err := body[importInput](r)
	if err != nil {
		return nil, err
	}
	report, err := a.Importer.Import(r.Context(), kind, in.Name, in.Hash, in.Rows)
	if err != nil {
		return nil, err
	}
	return importResult{
		Stored: len(report.Errors) == 0, Errors: nonNil(report.Errors), Warnings: nonNil(report.Warnings),
		Count: len(report.Rows), Groups: nonNil(report.Groups), Created: nonNil(report.Created),
		Added: report.Added, Existing: report.Existing, Conflicts: report.Conflicts, SameAs: report.SameAs, SameAt: report.SameAt, Blank: report.Blank,
	}, nil
}

func (a *api) clearFile(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	return nil, a.Importer.Clear(r.Context(), kind)
}

// fileRows is a stored file as the screens show it: the cells of the rows of one month.
// rowConflict says that the displayed row at Index is the stored row ID, for which a later import offered other
// content (Offered).
type rowConflict struct {
	Index   int   `json:"index"`
	ID      int64 `json:"id"`
	Offered []any `json:"offered"`
}

// batchInfo is one import that still has rows.
type batchInfo struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	At   string `json:"at"`
	Rows int    `json:"rows"`
}

// fileRows is a stored file as the screens show it: the cells of the rows, which stored row and which import each
// came from, the imports, and the rows a later import offered other content for.
type fileRows struct {
	Rows      [][]any       `json:"rows"`
	IDs       []int64       `json:"ids"`
	BatchIDs  []int64       `json:"batchIds"`
	Batches   []batchInfo   `json:"batches"`
	Conflicts []rowConflict `json:"conflicts"`
}

func (a *api) fileRows(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	month, err := monthParam(r)
	if err != nil {
		return nil, err
	}
	rows, err := a.Data.Rows(r.Context(), kind, month)
	if err != nil {
		return nil, err
	}
	cells, err := decodeRows(rows)
	if err != nil {
		return nil, err
	}
	conflicts, err := conflictsOf(rows)
	if err != nil {
		return nil, err
	}
	batches, err := a.Data.Batches(r.Context(), kind)
	out := fileRows{Rows: cells, IDs: make([]int64, len(rows)), BatchIDs: make([]int64, len(rows)), Batches: make([]batchInfo, len(batches)), Conflicts: conflicts}
	for i, row := range rows {
		out.IDs[i], out.BatchIDs[i] = row.ID, row.BatchID
	}
	for i, b := range batches {
		out.Batches[i] = batchInfo{ID: b.ID, Name: b.Name, At: b.At, Rows: b.Rows}
	}
	return out, err
}

type editInput struct {
	Cells []any `json:"cells"`
}

// editRow replaces the cells of one stored row.
func (a *api) editRow(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	id, err := pathID(r)
	if err != nil {
		return nil, err
	}
	in, err := body[editInput](r)
	if err != nil {
		return nil, err
	}
	return nil, a.Importer.EditRow(r.Context(), kind, id, in.Cells)
}

// deleteBatch removes the rows one import added.
func (a *api) deleteBatch(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	id, err := pathID(r)
	if err != nil {
		return nil, err
	}
	n, err := a.Importer.DeleteBatch(r.Context(), kind, id)
	return map[string]int{"deleted": n}, err
}

// backups lists the automatic backups.
func (a *api) backups(*http.Request) (any, error) {
	dir, files, err := a.Backups()
	return map[string]any{"dir": dir, "files": files}, err
}

// undelete puts back the rows the latest removal took out.
func (a *api) undelete(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	n, err := a.Importer.Undelete(r.Context(), kind)
	return map[string]int{"restored": n}, err
}

// bulkPerson is one person to add.
type bulkPerson struct {
	Name   string `json:"name"`
	DeptID int64  `json:"deptId"`
}

// skippedPerson is a person who was not added, and why.
type skippedPerson struct {
	Name   string `json:"name"`
	Reason string `json:"reason"`
}

// createPeople adds many people at once, each without a salary; the ones that cannot be added are named with the reason.
func (a *api) createPeople(r *http.Request) (any, error) {
	in, err := body[struct {
		Items []bulkPerson `json:"items"`
	}](r)
	if err != nil {
		return nil, err
	}
	created, skipped := 0, []skippedPerson{}
	for _, p := range in.Items {
		_, err := a.Employees.Create(r.Context(), directory.EmployeeInput{Name: p.Name, DeptID: p.DeptID})
		switch {
		case err == nil:
			created++
		case directory.IsValidation(err):
			skipped = append(skipped, skippedPerson{Name: p.Name, Reason: err.Error()})
		default:
			return nil, err
		}
	}
	return map[string]any{"created": created, "skipped": skipped}, nil
}

type deleteInput struct {
	IDs []int64 `json:"ids"`
}

// deleteRows removes the rows the person selected.
func (a *api) deleteRows(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	in, err := body[deleteInput](r)
	if err != nil {
		return nil, err
	}
	n, err := a.Importer.DeleteRows(r.Context(), kind, in.IDs)
	return map[string]int{"deleted": n}, err
}

// undoImport removes the rows the latest import added.
func (a *api) undoImport(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	n, err := a.Importer.UndoLast(r.Context(), kind)
	return map[string]int{"deleted": n}, err
}

type resolveInput struct {
	UseFile bool `json:"useFile"`
}

// resolveRow settles the conflict of one stored row.
func (a *api) resolveRow(r *http.Request) (any, error) {
	kind, err := kindOf(r)
	if err != nil {
		return nil, err
	}
	id, err := pathID(r)
	if err != nil {
		return nil, err
	}
	in, err := body[resolveInput](r)
	if err != nil {
		return nil, err
	}
	return nil, a.Importer.Resolve(r.Context(), kind, id, in.UseFile)
}

func (a *api) calculate(r *http.Request) (any, error) {
	month, err := monthParam(r)
	if err != nil {
		return nil, err
	}
	return a.Calculation.Report(r.Context(), month)
}

func (a *api) export(r *http.Request) (any, error) {
	month, err := monthParam(r)
	if err != nil {
		return nil, err
	}
	report, err := a.Calculation.Report(r.Context(), month)
	if err != nil {
		return nil, err
	}
	if report.Month == 0 {
		return nil, directory.ValidationError("Chưa có dữ liệu để xuất.")
	}
	report = report.Approved()
	settings, err := a.Rules.Get(r.Context())
	if err != nil {
		return nil, err
	}
	if ids, filtered := employeeFilter(r); filtered {
		report = report.Only(ids)
	}
	data, err := export.Workbook(report, settings)
	return download{export.Filename(report.Month), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", data}, err
}

func (a *api) seed(r *http.Request) (any, error) {
	return nil, a.Maintenance.Seed(r.Context(), r.PathValue("part"))
}

func (a *api) reset(r *http.Request) (any, error) { return nil, a.Maintenance.Reset(r.Context()) }

// logLimit is how many of the latest entries the log screen receives.
const logLimit = 5000

// activityLog is the latest entries of the activity log, newest first.
func (a *api) activityLog(r *http.Request) (any, error) {
	entries, err := a.Data.LogEntries(r.Context(), logLimit)
	return map[string]any{"entries": entries}, err
}

func (a *api) state(r *http.Request) (any, error) { return a.Maintenance.State(r.Context()) }

func (a *api) backup(r *http.Request) (any, error) {
	data, err := a.Data.Backup(r.Context())
	name := "ot-manager-" + a.Now().Format("20060102-1504") + ".db"
	return download{name, "application/octet-stream", data}, err
}

func (a *api) restore(r *http.Request) (any, error) {
	data, err := rawBody(r)
	if err != nil {
		return nil, err
	}
	return nil, a.Data.Restore(r.Context(), data)
}

// shutdown answers first and stops the application a moment later.
func (a *api) shutdown(*http.Request) (any, error) {
	time.AfterFunc(200*time.Millisecond, a.Shutdown)
	return nil, nil
}
