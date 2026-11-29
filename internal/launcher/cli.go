package launcher

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/jooservices/ot-manager/internal/update"
)

// Repository is where the releases of the application are published.
const Repository = "jooservices/ot-manager"

// Env is everything Main needs from the outside, so it can be tested without touching the system.
type Env struct {
	Context context.Context // ends the application when cancelled, besides Ctrl+C
	Args    []string
	Stdout  io.Writer
	Stderr  io.Writer
	GOOS    string
	GOARCH  string
	Exe     func() (string, error) // the path of the running program
	Getenv  func(string) string
	Home    func() (string, error)
	Version string
	Web     fs.FS
	Start   Runner // starts a program (the browser opener)
}

// Seams of the self-check: the temporary folder and the waits, which tests replace.
var (
	makeTemp     = os.MkdirTemp
	startTimeout = 20 * time.Second
	stopTimeout  = 10 * time.Second
)

const (
	exitOK    = 0
	exitError = 1
	exitUsage = 2
)

// Main parses the command line and runs the application; it returns the process exit code.
func Main(env Env) int {
	flags := flag.NewFlagSet("ot-manager", flag.ContinueOnError)
	flags.SetOutput(env.Stderr)
	dir := flags.String("data-dir", "", "thư mục chứa dữ liệu (mặc định: thư mục dữ liệu của hệ điều hành)")
	port := flags.Int("port", DefaultPort, "cổng ưu tiên; nếu bận sẽ dùng cổng trống bất kỳ")
	noBrowser := flags.Bool("no-browser", false, "không tự mở trình duyệt")
	check := flags.Bool("check", false, "tự kiểm tra: chạy thử, gọi API rồi thoát")
	version := flags.Bool("version", false, "in phiên bản rồi thoát")
	if err := flags.Parse(env.Args); err != nil {
		return exitUsage
	}
	if *version {
		_, _ = fmt.Fprintln(env.Stdout, env.Version)
		return exitOK
	}
	exe, _ := env.Exe() // when unknown, an update reports that it cannot replace the program
	o := Options{Port: *port, NoBrowser: *noBrowser, Version: env.Version, Web: env.Web, Out: env.Stdout,
		Open:    func(url string) error { return OpenBrowser(env.GOOS, url, env.Start) },
		Updates: update.Checker{Repo: Repository}, Exe: exe, GOOS: env.GOOS, GOARCH: env.GOARCH, Start: env.Start}
	return execute(env, o, *dir, *check)
}

// execute resolves the data folder and runs either the self-check or the application.
func execute(env Env, o Options, dir string, check bool) int {
	ctx, stop := signal.NotifyContext(env.Context, os.Interrupt, syscall.SIGTERM)
	defer stop()
	var err error
	switch {
	case check:
		err = Check(ctx, o, Run)
	default:
		if o.DataDir, err = dataDirOf(env, dir); err == nil {
			err = Run(ctx, o)
		}
	}
	if err != nil {
		_, _ = fmt.Fprintln(env.Stderr, "Lỗi:", err)
		return exitError
	}
	return exitOK
}

func dataDirOf(env Env, dir string) (string, error) {
	if dir != "" {
		return dir, nil
	}
	return DataDir(env.GOOS, env.Getenv, env.Home)
}

// Check starts the application on a free port with a throwaway database, calls the API and the page like a
// browser would, asks it to stop and verifies that it does. It is the smoke test of a built binary.
func Check(ctx context.Context, o Options, run func(context.Context, Options) error) error {
	dir, err := makeTemp("", "ot-manager-check-")
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(dir) }()
	ready, done := make(chan string, 1), make(chan error, 1)
	o.DataDir, o.Port, o.NoBrowser = dir, 0, true
	o.Ready = func(base string) { ready <- base }
	go func() { done <- run(ctx, o) }()
	select {
	case base := <-ready:
		if err := probe(ctx, base); err != nil {
			return err
		}
	case err := <-done:
		return fmt.Errorf("the application stopped at start: %w", err)
	case <-time.After(startTimeout):
		return errors.New("the application did not start in time")
	}
	select {
	case err := <-done:
		return err
	case <-time.After(stopTimeout):
		return errors.New("the application did not stop in time")
	}
}

// probe makes the requests a browser makes, then asks the application to stop.
func probe(ctx context.Context, base string) error {
	checks := []struct{ method, path, want string }{
		{http.MethodGet, "/api/health", `"status":"ok"`},
		{http.MethodGet, "/", "<html"},
		{http.MethodGet, "/api/bootstrap", `"version"`},
		{http.MethodPost, "/api/shutdown", ""},
	}
	for _, c := range checks {
		if err := request(ctx, c.method, base, c.path, c.want); err != nil {
			return err
		}
	}
	return nil
}

func request(ctx context.Context, method, base, path, want string) error {
	req, err := http.NewRequestWithContext(ctx, method, base+path, nil)
	if err != nil {
		return err
	}
	req.Header.Set("Origin", base)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	data, err := io.ReadAll(resp.Body)
	if resp.StatusCode >= 300 || !strings.Contains(string(data), want) {
		return fmt.Errorf("%s %s: status %d, body %.80q", method, path, resp.StatusCode, data)
	}
	return err
}
