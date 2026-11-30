package launcher

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func cliEnv(t *testing.T, ctx context.Context, args ...string) (Env, *output, *bytes.Buffer) {
	t.Helper()
	out, errOut := &output{}, &bytes.Buffer{}
	return Env{
		Context: ctx, Args: args, Stdout: out, Stderr: errOut, GOOS: "linux", Version: "9.9", Web: site,
		Getenv: func(k string) string {
			if k == "XDG_DATA_HOME" {
				return t.TempDir()
			}
			return ""
		},
		Home:  func() (string, error) { return t.TempDir(), nil },
		Exe:   func() (string, error) { return "/opt/ot-manager", nil },
		Start: func(string, ...string) error { return nil },
	}, out, errOut
}

func TestMainPrintsTheVersion(t *testing.T) {
	env, out, _ := cliEnv(t, context.Background(), "--version")
	testkit.Eq(t, "exit", Main(env), 0)
	testkit.Eq(t, "output", strings.TrimSpace(out.String()), "9.9")
}

func TestMainRejectsAnUnknownFlag(t *testing.T) {
	env, _, errOut := cliEnv(t, context.Background(), "--nope")
	testkit.Eq(t, "exit", Main(env), 2)
	contains(t, errOut.String(), "nope")
}

func TestMainRunsUntilItsContextEnds(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	env, out, _ := cliEnv(t, ctx, "--no-browser", "--port", "0")
	code := make(chan int, 1)
	go func() { code <- Main(env) }()
	deadline := time.Now().Add(10 * time.Second)
	for !strings.Contains(out.String(), "đang chạy tại") && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	contains(t, out.String(), "OT Manager 9.9 đang chạy tại http://127.0.0.1:")
	cancel()
	testkit.Eq(t, "exit", <-code, 0)
}

func TestMainUsesTheDataDirFlag(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	env, out, _ := cliEnv(t, ctx, "--no-browser", "--port", "0", "--data-dir", t.TempDir())
	code := make(chan int, 1)
	go func() { code <- Main(env) }()
	for !strings.Contains(out.String(), "đang chạy tại") {
		time.Sleep(10 * time.Millisecond)
	}
	cancel()
	testkit.Eq(t, "exit", <-code, 0)
}

func TestMainReportsAMissingHomeFolder(t *testing.T) {
	env, _, errOut := cliEnv(t, context.Background(), "--no-browser")
	env.Getenv = func(string) string { return "" }
	env.Home = func() (string, error) { return "", errors.New("no home") }
	testkit.Eq(t, "exit", Main(env), 1)
	contains(t, errOut.String(), "Lỗi:")
}

func TestMainCheckRunsTheSelfTest(t *testing.T) {
	env, _, errOut := cliEnv(t, context.Background(), "--check")
	testkit.Eq(t, "exit", Main(env), 0)
	testkit.Eq(t, "no error output", errOut.String(), "")
}

// fake is an application that answers the self-check like the real one.
func fake(t *testing.T, status int) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/api/health":
			_, _ = w.Write([]byte(`{"status":"ok"}`))
		case "/api/bootstrap":
			_, _ = w.Write([]byte(`{"version":"x"}`))
		case "/":
			_, _ = w.Write([]byte("<html>"))
		default:
			w.WriteHeader(status)
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func shortTimeouts(t *testing.T) {
	t.Helper()
	s, e := startTimeout, stopTimeout
	startTimeout, stopTimeout = 100*time.Millisecond, 100*time.Millisecond
	t.Cleanup(func() { startTimeout, stopTimeout = s, e })
}

func TestCheckPassesWhenEveryStepAnswers(t *testing.T) {
	srv := fake(t, http.StatusNoContent)
	// The application takes a moment to stop after it is ready; stopping at once would race with being ready.
	run := func(_ context.Context, o Options) error {
		o.Ready(srv.URL)
		time.Sleep(30 * time.Millisecond)
		return nil
	}
	testkit.NoError(t, Check(context.Background(), Options{Out: &bytes.Buffer{}}, run))
}

func TestCheckFailsWhenAStepDoesNotAnswerAsExpected(t *testing.T) {
	srv := fake(t, http.StatusInternalServerError)
	run := func(_ context.Context, o Options) error { o.Ready(srv.URL); return nil }
	testkit.Fails(t, "shutdown refused", Check(context.Background(), Options{}, run))
	empty := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("nothing")) }))
	t.Cleanup(empty.Close)
	run = func(_ context.Context, o Options) error { o.Ready(empty.URL); return nil }
	testkit.Fails(t, "wrong body", Check(context.Background(), Options{}, run))
}

func TestCheckFailsWhenTheApplicationCannotBeReached(t *testing.T) {
	run := func(_ context.Context, o Options) error { o.Ready("http://[::1"); return nil }
	testkit.Fails(t, "bad address", Check(context.Background(), Options{}, run))
	gone := fake(t, http.StatusNoContent)
	gone.Close()
	run = func(_ context.Context, o Options) error { o.Ready(gone.URL); return nil }
	testkit.Fails(t, "connection refused", Check(context.Background(), Options{}, run))
}

func TestCheckFailsWhenTheApplicationStopsAtStart(t *testing.T) {
	run := func(context.Context, Options) error { return errors.New("no database") }
	err := Check(context.Background(), Options{}, run)
	contains(t, err.Error(), "stopped at start")
}

func TestCheckGivesUpWhenTheApplicationNeverStarts(t *testing.T) {
	shortTimeouts(t)
	release := make(chan struct{})
	t.Cleanup(func() { close(release) })
	run := func(context.Context, Options) error { <-release; return nil }
	err := Check(context.Background(), Options{}, run)
	contains(t, err.Error(), "did not start in time")
}

func TestCheckGivesUpWhenTheApplicationNeverStops(t *testing.T) {
	shortTimeouts(t)
	srv := fake(t, http.StatusNoContent)
	release := make(chan struct{})
	t.Cleanup(func() { close(release) })
	run := func(_ context.Context, o Options) error { o.Ready(srv.URL); <-release; return nil }
	err := Check(context.Background(), Options{}, run)
	contains(t, err.Error(), "did not stop in time")
}

func TestMainOpensTheBrowserThroughTheSystemOpener(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	env, out, _ := cliEnv(t, ctx, "--port", "0")
	opened := make(chan string, 1)
	env.Start = func(name string, args ...string) error { opened <- name + " " + args[0]; return nil }
	code := make(chan int, 1)
	go func() { code <- Main(env) }()
	got := <-opened
	contains(t, got, "xdg-open http://127.0.0.1:")
	_ = out
	cancel()
	testkit.Eq(t, "exit", <-code, 0)
}

func TestCheckFailsWhenNoTemporaryFolderCanBeMade(t *testing.T) {
	boom := errors.New("disk full")
	old := makeTemp
	makeTemp = func(string, string) (string, error) { return "", boom }
	t.Cleanup(func() { makeTemp = old })
	testkit.ErrIs(t, "temp", Check(context.Background(), Options{}, Run), boom)
}
