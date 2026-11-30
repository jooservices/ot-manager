// Package httpapi is the JSON API and the static site of the local application. It only translates requests
// to calls of the services and their results to responses; every rule lives in the services.
package httpapi

import (
	"context"
	"io/fs"
	"log"
	"net/http"
	"time"

	"github.com/jooservices/ot-manager/internal/backup"
	"github.com/jooservices/ot-manager/internal/calculation"
	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/importer"
	"github.com/jooservices/ot-manager/internal/maintenance"
	"github.com/jooservices/ot-manager/internal/quiz"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/store"
)

// Data is the part of the repository the API reads directly.
type Data interface {
	FileInfo(ctx context.Context, kind store.Kind) (store.File, error)
	RowCount(ctx context.Context, kind store.Kind) (int, error)
	Rows(ctx context.Context, kind store.Kind, month int) ([]store.Row, error)
	Batches(ctx context.Context, kind store.Kind) ([]store.Batch, error)
	Months(ctx context.Context) ([]int, error)
	MonthsOf(ctx context.Context, kind store.Kind) ([]int, error)
	Backup(ctx context.Context) ([]byte, error)
	Restore(ctx context.Context, data []byte) error
	LogEntries(ctx context.Context, limit int64) ([]store.LogEntry, error)
}

// Maintenance adds sample data and resets the application.
type Maintenance interface {
	Seed(ctx context.Context, part string) error
	Reset(ctx context.Context) error
	State(ctx context.Context) (maintenance.State, error)
}

// Config wires the API to the services behind it.
type Config struct {
	Departments directory.Departments
	Employees   directory.Employees
	Holidays    directory.Holidays
	Rules       rules.Service
	Importer    importer.Service
	Calculation calculation.Service
	Quiz        quiz.Service
	Approver    Approver // approves and withdraws the overtime without clocking, with a log
	Data        Data
	Maintenance Maintenance
	Backups     func() (dir string, files []backup.Info, err error) // the automatic backups kept next to the data
	Shutdown    func()                                              // stops the application
	Updater     Updater                                             // finds and installs a newer release
	Restart     func()                                              // stops the application and starts it again
	Web         fs.FS                                               // the built user interface
	Version     string
	Now         func() time.Time
	Logf        func(format string, args ...any) // where unexpected errors are written
}

type api struct{ Config }

// route is one endpoint: it returns a value to send as JSON, a download, or nil for "no content".
type route func(r *http.Request) (any, error)

// New returns the handler of the whole application.
func New(c Config) http.Handler {
	if c.Now == nil {
		c.Now = time.Now
	}
	if c.Logf == nil {
		c.Logf = log.Printf
	}
	a := &api{c}
	mux := http.NewServeMux()
	for pattern, h := range a.routes() {
		mux.HandleFunc(pattern, serve(a.Logf, h))
	}
	mux.Handle("/", http.FileServerFS(c.Web))
	return guard(mux)
}

func (a *api) routes() map[string]route {
	return map[string]route{
		"GET /api/health":                      a.health,
		"GET /api/bootstrap":                   a.bootstrap,
		"GET /api/departments/suggest-key":     a.suggestKey,
		"POST /api/departments":                a.createDepartment,
		"PUT /api/departments/{id}":            a.updateDepartment,
		"DELETE /api/departments/{id}":         a.deleteDepartment,
		"POST /api/employees":                  a.createEmployee,
		"PUT /api/employees/{id}":              a.updateEmployee,
		"DELETE /api/employees/{id}":           a.deleteEmployee,
		"POST /api/holidays":                   a.saveHoliday,
		"POST /api/holidays/range":             a.saveHolidayRange,
		"DELETE /api/holidays/{day}":           a.deleteHoliday,
		"PUT /api/rules":                       a.putRules,
		"POST /api/files/{kind}":               a.importFile,
		"DELETE /api/files/{kind}":             a.clearFile,
		"GET /api/data/{kind}":                 a.fileRows,
		"POST /api/data/{kind}/{id}/resolve":   a.resolveRow,
		"DELETE /api/data/{kind}/rows":         a.deleteRows,
		"PUT /api/data/{kind}/{id}":            a.editRow,
		"POST /api/data/{kind}/undelete":       a.undelete,
		"DELETE /api/data/{kind}/batches/{id}": a.deleteBatch,
		"GET /api/backups":                     a.backups,
		"POST /api/employees/bulk":             a.createPeople,
		"POST /api/data/{kind}/undo":           a.undoImport,
		"GET /api/calculation":                 a.calculate,
		"GET /api/export":                      a.export,
		"POST /api/seed/{part}":                a.seed,
		"POST /api/reset":                      a.reset,
		"GET /api/state":                       a.state,
		"GET /api/log":                         a.activityLog,
		"GET /api/backup":                      a.backup,
		"POST /api/restore":                    a.restore,
		"POST /api/shutdown":                   a.shutdown,
		"POST /api/approvals":                  a.approval,
		"GET /api/quiz":                        a.nextQuiz,
		"POST /api/quiz":                       a.answerQuiz,
		"PUT /api/quiz/enabled":                a.setQuiz,
		"GET /api/update":                      a.checkUpdate,
		"POST /api/update":                     a.installUpdate,
	}
}
