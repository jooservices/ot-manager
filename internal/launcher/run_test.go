package launcher

import (
	"bytes"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"testing/fstest"
	"time"

	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

var site = fstest.MapFS{"index.html": {Data: []byte("<html>ok</html>")}}

// output is a goroutine-safe buffer.
type output struct {
	mu  sync.Mutex
	buf bytes.Buffer
}

func (o *output) Write(p []byte) (int, error) {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.buf.Write(p)
}

func (o *output) String() string {
	o.mu.Lock()
	defer o.mu.Unlock()
	return o.buf.String()
}

type running struct {
	base string
	done chan error
	out  *output
}

// start runs the application on a free port and waits until it answers.
func start(t *testing.T, ctx context.Context, mutate func(*Options)) running {
	t.Helper()
	out := &output{}
	ready := make(chan string, 1)
	o := Options{DataDir: t.TempDir(), NoBrowser: true, Version: "t", Web: site, Out: out, Ready: func(b string) { ready <- b }}
	if mutate != nil {
		mutate(&o)
	}
	done := make(chan error, 1)
	go func() { done <- Run(ctx, o) }()
	select {
	case base := <-ready:
		return running{base, done, out}
	case err := <-done:
		t.Fatalf("stopped at start: %v", err)
	case <-time.After(10 * time.Second):
		t.Fatal("did not start")
	}
	return running{}
}

func (r running) wait(t *testing.T) error {
	t.Helper()
	select {
	case err := <-r.done:
		return err
	case <-time.After(10 * time.Second):
		t.Fatal("did not stop")
	}
	return nil
}

func get(t *testing.T, url string) string {
	t.Helper()
	resp := testkit.Must(http.Get(url)).At(t)
	defer func() { _ = resp.Body.Close() }()
	return string(testkit.Must(io.ReadAll(resp.Body)).At(t))
}

func TestTheApplicationServesUntilItsContextEnds(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	r := start(t, ctx, nil)
	contains(t, get(t, r.base+"/api/health"), `"status":"ok"`)
	contains(t, get(t, r.base+"/"), "<html>ok</html>")
	contains(t, r.out.String(), "OT Manager t đang chạy tại "+r.base)
	cancel()
	testkit.NoError(t, r.wait(t))
}

func contains(t *testing.T, s, want string) {
	t.Helper()
	if !strings.Contains(s, want) {
		t.Errorf("%q does not contain %q", s, want)
	}
}

func TestThePageCanStopTheApplication(t *testing.T) {
	r := start(t, context.Background(), nil)
	req := testkit.Must(http.NewRequest("POST", r.base+"/api/shutdown", nil)).At(t)
	req.Header.Set("Origin", r.base)
	resp := testkit.Must(http.DefaultClient.Do(req)).At(t)
	_ = resp.Body.Close()
	testkit.NoError(t, r.wait(t))
}

func TestTheDatabaseSurvivesARestart(t *testing.T) {
	dir := t.TempDir()
	ctx, cancel := context.WithCancel(context.Background())
	r := start(t, ctx, func(o *Options) { o.DataDir = dir })
	resp := testkit.Must(http.Post(r.base+"/api/departments", "application/json", strings.NewReader(`{"name":"Bảo trì","key":"BTR"}`))).At(t)
	_ = resp.Body.Close()
	cancel()
	testkit.NoError(t, r.wait(t))
	again := start(t, context.Background(), func(o *Options) { o.DataDir = dir })
	contains(t, get(t, again.base+"/api/bootstrap"), `"key":"BTR"`)
	req := testkit.Must(http.NewRequest("POST", again.base+"/api/shutdown", nil)).At(t)
	_ = testkit.Must(http.DefaultClient.Do(req)).At(t).Body.Close()
	testkit.NoError(t, again.wait(t))
}

func TestTheBrowserIsOpenedUnlessDisabled(t *testing.T) {
	var opened string
	ctx, cancel := context.WithCancel(context.Background())
	r := start(t, ctx, func(o *Options) {
		o.NoBrowser = false
		o.Open = func(url string) error { opened = url; return nil }
	})
	testkit.Eq(t, "opened", opened, r.base)
	cancel()
	testkit.NoError(t, r.wait(t))
}

func TestAFailureToOpenTheBrowserIsOnlyReported(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	r := start(t, ctx, func(o *Options) {
		o.NoBrowser = false
		o.Open = func(string) error { return errors.New("no browser") }
	})
	contains(t, r.out.String(), "Không mở được trình duyệt")
	cancel()
	testkit.NoError(t, r.wait(t))
}

func TestASecondInstanceOnlyOpensTheBrowser(t *testing.T) {
	probe := testkit.Must(net.Listen("tcp", "127.0.0.1:0")).At(t)
	port := probe.Addr().(*net.TCPAddr).Port
	testkit.NoError(t, probe.Close())
	ctx, cancel := context.WithCancel(context.Background())
	first := start(t, ctx, func(o *Options) { o.Port = port })
	var opened string
	out := &output{}
	err := Run(context.Background(), Options{DataDir: t.TempDir(), Port: port, Out: out, Open: func(u string) error { opened = u; return nil }})
	testkit.NoError(t, err)
	testkit.Eq(t, "opened the first", opened, first.base)
	contains(t, out.String(), "đã chạy sẵn")
	cancel()
	testkit.NoError(t, first.wait(t))
}

func TestStartFailuresAreReturned(t *testing.T) {
	file := filepath.Join(t.TempDir(), "file")
	testkit.NoError(t, os.WriteFile(file, nil, 0o600))
	base := Options{NoBrowser: true, Out: io.Discard, Web: site}

	notADir := base
	notADir.DataDir = filepath.Join(file, "sub")
	testkit.Fails(t, "data folder", Run(context.Background(), notADir))

	dbIsDir := base
	dbIsDir.DataDir = t.TempDir()
	testkit.NoError(t, os.Mkdir(filepath.Join(dbIsDir.DataDir, "ot-manager.db"), 0o700))
	testkit.Fails(t, "database", Run(context.Background(), dbIsDir))

	noPort := base
	noPort.DataDir = t.TempDir()
	noPort.Listen = func(int) (net.Listener, error) { return nil, errors.New("no port") }
	testkit.Fails(t, "port", Run(context.Background(), noPort))
}

func TestAFailureToSeedTheHolidaysIsReturned(t *testing.T) {
	boom := errors.New("seed")
	old := ensureDefaults
	ensureDefaults = func(context.Context, *store.Store) error { return boom }
	t.Cleanup(func() { ensureDefaults = old })
	err := Run(context.Background(), Options{DataDir: t.TempDir(), NoBrowser: true, Out: io.Discard})
	testkit.ErrIs(t, "seed", err, boom)
}

func TestAServerThatCannotServeIsAnError(t *testing.T) {
	l := testkit.Must(net.Listen("tcp", "127.0.0.1:0")).At(t)
	testkit.NoError(t, l.Close())
	err := Run(context.Background(), Options{DataDir: t.TempDir(), NoBrowser: true, Out: io.Discard, Web: site, Listen: func(int) (net.Listener, error) { return l, nil }})
	testkit.Fails(t, "serve", err)
}

type brokenWriter struct{}

func (brokenWriter) Write([]byte) (int, error) { return 0, errors.New("closed pipe") }

func TestAFailureToPrintStopsTheApplication(t *testing.T) {
	err := Run(context.Background(), Options{DataDir: t.TempDir(), NoBrowser: true, Out: brokenWriter{}, Web: site})
	testkit.Fails(t, "print", err)
}

func TestTheSampleDataCanBeLoadedThroughTheApplication(t *testing.T) {
	r := start(t, context.Background(), nil)
	for _, part := range []string{"departments", "employees", "ot", "bcc"} {
		req := testkit.Must(http.NewRequest("POST", r.base+"/api/seed/"+part, nil)).At(t)
		resp := testkit.Must(http.DefaultClient.Do(req)).At(t)
		_ = resp.Body.Close()
		testkit.Eq(t, part, resp.StatusCode, http.StatusNoContent)
	}
	req := testkit.Must(http.NewRequest("POST", r.base+"/api/shutdown", nil)).At(t)
	_ = testkit.Must(http.DefaultClient.Do(req)).At(t).Body.Close()
	testkit.NoError(t, r.wait(t))
}

func TestStoppingTheApplicationKeepsABackupAndTheNextRunListsIt(t *testing.T) {
	dir := t.TempDir()
	ctx, cancel := context.WithCancel(context.Background())
	r := start(t, ctx, func(o *Options) { o.DataDir = dir })
	contains(t, get(t, r.base+"/api/backups"), `"files":[]`)
	cancel()
	testkit.NoError(t, r.wait(t))
	kept := testkit.Must(os.ReadDir(filepath.Join(dir, "backups"))).At(t)
	testkit.Eq(t, "one backup", len(kept), 1)
	again := start(t, context.Background(), func(o *Options) { o.DataDir = dir })
	contains(t, get(t, again.base+"/api/backups"), kept[0].Name())
	req := testkit.Must(http.NewRequest("POST", again.base+"/api/shutdown", nil)).At(t)
	_ = testkit.Must(http.DefaultClient.Do(req)).At(t).Body.Close()
	testkit.NoError(t, again.wait(t))
}

func TestABackupThatCannotBeKeptIsReportedWhenTheApplicationStops(t *testing.T) {
	dir := t.TempDir()
	ctx, cancel := context.WithCancel(context.Background())
	r := start(t, ctx, func(o *Options) { o.DataDir = dir })
	testkit.NoError(t, os.WriteFile(filepath.Join(dir, "backups"), []byte("a file where the folder should be"), 0o600))
	cancel()
	testkit.Fails(t, "backup", r.wait(t))
}
