package launcher

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/jooservices/ot-manager/internal/testkit"
	"github.com/jooservices/ot-manager/internal/update"
)

// githubWith serves one release, "v0.2.0", whose package holds the given program.
func githubWith(t *testing.T, program string) *httptest.Server {
	t.Helper()
	var pack bytes.Buffer
	gz := gzip.NewWriter(&pack)
	tw := tar.NewWriter(gz)
	testkit.NoError(t, tw.WriteHeader(&tar.Header{Name: "ot-manager", Typeflag: tar.TypeReg, Mode: 0o755, Size: int64(len(program))}))
	_, _ = tw.Write([]byte(program))
	testkit.NoError(t, tw.Close())
	testkit.NoError(t, gz.Close())
	name := "ot-manager_v0.2.0_linux_amd64.tar.gz"
	sum := sha256.Sum256(pack.Bytes())
	mux := http.NewServeMux()
	var srv *httptest.Server
	mux.HandleFunc("/repos/o/n/releases/latest", func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(update.Release{Tag: "v0.2.0", Page: "page", Assets: []update.Asset{
			{Name: name, URL: srv.URL + "/pack"}, {Name: "SHA256SUMS", URL: srv.URL + "/sums"}}})
	})
	mux.HandleFunc("/pack", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write(pack.Bytes()) })
	mux.HandleFunc("/sums", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = fmt.Fprintf(w, "%s  %s\n", hex.EncodeToString(sum[:]), name)
	})
	srv = httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv
}

func postUpdate(t *testing.T, base string) int {
	t.Helper()
	req := testkit.Must(http.NewRequest("POST", base+"/api/update", nil)).At(t)
	req.Header.Set("Origin", base)
	resp := testkit.Must(http.DefaultClient.Do(req)).At(t)
	_ = resp.Body.Close()
	return resp.StatusCode
}

func TestAnUpdateReplacesTheProgramKeepsTheDataAndStartsTheNewVersion(t *testing.T) {
	gh := githubWith(t, "new program")
	exe := filepath.Join(t.TempDir(), "ot-manager")
	testkit.NoError(t, os.WriteFile(exe, []byte("old program"), 0o755))
	dir := t.TempDir()
	var started []string
	r := start(t, context.Background(), func(o *Options) {
		o.DataDir, o.Version, o.Exe, o.GOOS, o.GOARCH = dir, "v0.1.0", exe, "linux", "amd64"
		o.Updates = update.Checker{Repo: "o/n", API: gh.URL, Client: gh.Client()}
		o.Start = func(name string, args ...string) error { started = append([]string{name}, args...); return nil }
	})
	resp := testkit.Must(http.Post(r.base+"/api/departments", "application/json", strings.NewReader(`{"name":"Bảo trì","key":"BTR"}`))).At(t)
	_ = resp.Body.Close()
	contains(t, get(t, r.base+"/api/update"), `"newer":true`)
	testkit.Eq(t, "status", postUpdate(t, r.base), http.StatusOK)
	testkit.NoError(t, r.wait(t))
	got, _ := os.ReadFile(exe)
	testkit.Eq(t, "program", string(got), "new program")
	port := r.base[strings.LastIndex(r.base, ":")+1:]
	testkit.Eq(t, "started", strings.Join(started, " "), exe+" --data-dir "+dir+" --port "+port+" --no-browser")
	_, err := os.Stat(filepath.Join(dir, "ot-manager.db"))
	testkit.NoError(t, err)
	again := start(t, context.Background(), func(o *Options) { o.DataDir = dir })
	stopWhenDone(t, again)
	contains(t, get(t, again.base+"/api/bootstrap"), `"key":"BTR"`)
}

func TestAFailedStartOfTheNewVersionIsReported(t *testing.T) {
	gh := githubWith(t, "new program")
	exe := filepath.Join(t.TempDir(), "ot-manager")
	testkit.NoError(t, os.WriteFile(exe, []byte("old program"), 0o755))
	r := start(t, context.Background(), func(o *Options) {
		o.Version, o.Exe, o.GOOS, o.GOARCH = "v0.1.0", exe, "linux", "amd64"
		o.Updates = update.Checker{Repo: "o/n", API: gh.URL, Client: gh.Client()}
		o.Start = func(string, ...string) error { return errors.New("cannot start") }
	})
	testkit.Eq(t, "status", postUpdate(t, r.base), http.StatusOK)
	testkit.Fails(t, "start error", r.wait(t))
}

// stopWhenDone shuts a server down at the end of the test, so that its data folder can be removed on every system.
func stopWhenDone(t *testing.T, r running) {
	t.Helper()
	t.Cleanup(func() {
		req := testkit.Must(http.NewRequest("POST", r.base+"/api/shutdown", nil)).At(t)
		req.Header.Set("Origin", r.base)
		_ = testkit.Must(http.DefaultClient.Do(req)).At(t).Body.Close()
		testkit.NoError(t, r.wait(t))
	})
}

func TestAnUpdateThatCannotBeFoundOrInstalledChangesNothing(t *testing.T) {
	offline := httptest.NewServer(http.NotFoundHandler())
	t.Cleanup(offline.Close)
	r := start(t, context.Background(), func(o *Options) {
		o.Version, o.Updates = "v0.1.0", update.Checker{Repo: "o/n", API: offline.URL, Client: offline.Client()}
	})
	stopWhenDone(t, r)
	testkit.Eq(t, "no release", postUpdate(t, r.base), http.StatusBadGateway)
	gh := githubWith(t, "x")
	r2 := start(t, context.Background(), func(o *Options) {
		o.Version, o.Exe, o.GOOS, o.GOARCH = "v0.1.0", filepath.Join(t.TempDir(), "missing"), "linux", "amd64"
		o.Updates = update.Checker{Repo: "o/n", API: gh.URL, Client: gh.Client()}
	})
	stopWhenDone(t, r2)
	testkit.Eq(t, "cannot replace", postUpdate(t, r2.base), http.StatusBadGateway)
}

func TestInstallFindsNoReleaseWhenGitHubIsUnreachable(t *testing.T) {
	r := releases{Options{Updates: update.Checker{Repo: "o/n", API: "http://127.0.0.1:1"}}}
	testkit.Fails(t, "install", r.Install(context.Background()))
}

func TestPortOfReadsTheAddress(t *testing.T) {
	testkit.Eq(t, "port", portOf("127.0.0.1:8080"), 8080)
	testkit.Eq(t, "no port", portOf("unix"), 0)
}

func TestAConnectionLeftOpenDoesNotStopTheProgramFromStopping(t *testing.T) {
	old := stopWait
	stopWait = 50 * time.Millisecond
	t.Cleanup(func() { stopWait = old })
	r := start(t, context.Background(), nil)
	conn := testkit.Must(net.Dial("tcp", strings.TrimPrefix(r.base, "http://"))).At(t)
	t.Cleanup(func() { _ = conn.Close() })
	_, err := conn.Write([]byte("GET /api/health HTTP/1.1\r\nHost: 127.0.0.1\r\n")) // a request that is never finished
	testkit.NoError(t, err)
	time.Sleep(50 * time.Millisecond)
	req := testkit.Must(http.NewRequest("POST", r.base+"/api/shutdown", nil)).At(t)
	req.Header.Set("Origin", r.base)
	_ = testkit.Must(http.DefaultClient.Do(req)).At(t).Body.Close()
	testkit.NoError(t, r.wait(t))
}
