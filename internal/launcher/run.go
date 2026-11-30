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
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/jooservices/ot-manager/internal/backup"
	"github.com/jooservices/ot-manager/internal/calculation"
	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/httpapi"
	"github.com/jooservices/ot-manager/internal/importer"
	"github.com/jooservices/ot-manager/internal/journal"
	"github.com/jooservices/ot-manager/internal/maintenance"
	"github.com/jooservices/ot-manager/internal/quiz"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/sample"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/update"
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
	Updates   update.Checker                  // where newer releases are looked for
	Exe       string                          // the running program, replaced by an update
	GOOS      string
	GOARCH    string
	Start     Runner // starts a program: the new version after an update
}

// ensureDefaults seeds the statutory holidays once; tests replace it to simulate a failure.
var ensureDefaults = func(ctx context.Context, st *store.Store) error {
	return directory.NewHolidays(st).EnsureDefaults(ctx)
}

// services wires the store to the HTTP API.
func services(st *store.Store, o Options, stop, restart func()) httpapi.Config {
	logged := journal.New(st) // what a person does through the pages is logged; the sample data is one entry per part
	seed := logged.Seeded(func(ctx context.Context, part string) error { return sample.Seed(ctx, st, importer.New(st), part) })
	return httpapi.Config{
		Departments: directory.NewDepartments(logged), Employees: directory.NewEmployees(logged), Holidays: directory.NewHolidays(logged),
		Rules: rules.New(logged), Importer: importer.New(logged), Calculation: calculation.New(st, rules.New(st)), Approver: logged, Quiz: quiz.New(st, logged), Data: logged,
		Maintenance: maintenance.New(logged, directory.NewHolidays(st), seed),
		Shutdown:    stop, Restart: restart, Updater: releases{o}, Web: o.Web, Version: o.Version,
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
	port := portOf(ln.Addr().String())
	restart, err := serve(ctx, ln, st, o)
	if err != nil || !restart {
		return err
	}
	// The data is saved and closed: only now does the new version start, on the same address.
	_ = st.Close() // closed twice is harmless: the deferred close finds it done
	return o.Start(o.Exe, "--data-dir", o.DataDir, "--port", strconv.Itoa(port), "--no-browser")
}

// portOf is the port of an address like 127.0.0.1:8080; 0 when it has none.
func portOf(addr string) int {
	_, port, err := net.SplitHostPort(addr)
	if err != nil {
		return 0
	}
	n, _ := strconv.Atoi(port)
	return n
}

// serve runs the HTTP server on ln until it is told to stop; the answer says whether it stopped to start again.
func serve(ctx context.Context, ln net.Listener, st *store.Store, o Options) (bool, error) {
	stopped, stopOnce := make(chan struct{}), sync.Once{}
	stop := func() { stopOnce.Do(func() { close(stopped) }) }
	var restarting atomic.Bool
	restart := func() { restarting.Store(true); stop() }
	srv := &http.Server{Handler: httpapi.New(services(st, o, stop, restart)), ReadHeaderTimeout: 10 * time.Second}
	failed := make(chan error, 1)
	go func() { failed <- srv.Serve(ln) }()
	base := "http://" + ln.Addr().String()
	if err := o.announce(base, "đang chạy"); err != nil {
		return false, errors.Join(err, srv.Close())
	}
	if o.Ready != nil {
		o.Ready(base)
	}
	select {
	case err := <-failed:
		return false, err
	case <-ctx.Done():
	case <-stopped:
	}
	shutdown, cancel := context.WithTimeout(context.Background(), stopWait)
	defer cancel()
	_, kept := backup.Keep(context.Background(), backupDir(o.DataDir), st.Backup, time.Now(), backupsKept)
	if srv.Shutdown(shutdown) != nil {
		_ = srv.Close() // a browser holding a connection open must not keep the program from stopping or restarting
	}
	return restarting.Load(), kept
}

// stopWait is how long the server waits for running requests before it closes their connections.
var stopWait = 5 * time.Second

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
