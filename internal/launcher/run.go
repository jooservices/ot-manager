package launcher

import (
	"context"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/jooservices/ot-manager/internal/backup"
	"github.com/jooservices/ot-manager/internal/calculation"
	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/httpapi"
	"github.com/jooservices/ot-manager/internal/importer"
	"github.com/jooservices/ot-manager/internal/journal"
	"github.com/jooservices/ot-manager/internal/maintenance"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/sample"
	"github.com/jooservices/ot-manager/internal/store"
)

// Options say where and how the application runs.
type Options struct {
	DataDir   string
	Port      int // preferred port, 0 for any free one
	NoBrowser bool
	Version   string
	Web       fs.FS
	Out       io.Writer
	Open      func(url string) error          // opens the browser
	Listen    func(int) (net.Listener, error) // binds the port; Listen when nil
	Ready     func(base string)               // called once the server answers
	Client    *http.Client                    // used to look for a running instance
}

// ensureDefaults seeds the statutory holidays once; tests replace it to simulate a failure.
var ensureDefaults = func(ctx context.Context, st *store.Store) error {
	return directory.NewHolidays(st).EnsureDefaults(ctx)
}

// services wires the store to the HTTP API.
func services(st *store.Store, o Options, stop func()) httpapi.Config {
	logged := journal.New(st) // what a person does through the pages is logged; the sample data is one entry per part
	seed := logged.Seeded(func(ctx context.Context, part string) error { return sample.Seed(ctx, st, importer.New(st), part) })
	return httpapi.Config{
		Departments: directory.NewDepartments(logged), Employees: directory.NewEmployees(logged), Holidays: directory.NewHolidays(logged),
		Rules: rules.New(logged), Importer: importer.New(logged), Calculation: calculation.New(st, rules.New(st)), Data: logged,
		Maintenance: maintenance.New(logged, directory.NewHolidays(st), seed),
		Shutdown:    stop, Web: o.Web, Version: o.Version,
		Backups: func() (string, []backup.Info, error) {
			files, err := backup.List(backupDir(o.DataDir))
			return backupDir(o.DataDir), files, err
		},
	}
}

// Run serves the application until ctx ends or the user stops it from the page. When another instance already
// answers on the preferred port it only opens the browser on it.
func Run(ctx context.Context, o Options) error {
	if o.Listen == nil {
		o.Listen = Listen
	}
	if o.Port != 0 && Running(ctx, http.DefaultClient, "http://127.0.0.1:"+fmt.Sprint(o.Port)) {
		return o.announce("http://127.0.0.1:"+fmt.Sprint(o.Port), "đã chạy sẵn")
	}
	if err := os.MkdirAll(o.DataDir, 0o700); err != nil {
		return err
	}
	st, err := store.Open(ctx, filepath.Join(o.DataDir, "ot-manager.db"))
	if err != nil {
		return err
	}
	defer func() { _ = st.Close() }()
	if err := ensureDefaults(ctx, st); err != nil {
		return err
	}
	ln, err := o.Listen(o.Port)
	if err != nil {
		return err
	}
	return serve(ctx, ln, st, o)
}

// serve runs the HTTP server on ln until it is told to stop.
func serve(ctx context.Context, ln net.Listener, st *store.Store, o Options) error {
	stopped, stopOnce := make(chan struct{}), sync.Once{}
	stop := func() { stopOnce.Do(func() { close(stopped) }) }
	srv := &http.Server{Handler: httpapi.New(services(st, o, stop)), ReadHeaderTimeout: 10 * time.Second}
	failed := make(chan error, 1)
	go func() { failed <- srv.Serve(ln) }()
	base := "http://" + ln.Addr().String()
	if err := o.announce(base, "đang chạy"); err != nil {
		return errors.Join(err, srv.Close())
	}
	if o.Ready != nil {
		o.Ready(base)
	}
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	case <-stopped:
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_, kept := backup.Keep(context.Background(), backupDir(o.DataDir), st.Backup, time.Now(), backupsKept)
	return errors.Join(srv.Shutdown(shutdown), kept)
}

// backupsKept is how many automatic backups stay; each time the application stops one is added.
const backupsKept = 10

// backupDir is the folder of the automatic backups, next to the database.
func backupDir(dataDir string) string { return filepath.Join(dataDir, "backups") }

// announce tells the user where the application is and opens the browser unless asked not to.
func (o Options) announce(base, state string) error {
	_, err := fmt.Fprintf(o.Out, "OT Manager %s %s tại %s\n", o.Version, state, base)
	if err != nil || o.NoBrowser {
		return err
	}
	if openErr := o.Open(base); openErr != nil {
		_, err = fmt.Fprintf(o.Out, "Không mở được trình duyệt tự động. Hãy mở địa chỉ trên bằng tay.\n")
	}
	return err
}
