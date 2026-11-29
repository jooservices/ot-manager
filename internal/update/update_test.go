package update

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

var ctx = context.Background()

func tarGz(t *testing.T, name, body string) []byte {
	t.Helper()
	var out bytes.Buffer
	gz := gzip.NewWriter(&out)
	tw := tar.NewWriter(gz)
	testkit.NoError(t, tw.WriteHeader(&tar.Header{Name: "dir/", Typeflag: tar.TypeDir, Mode: 0o755}))
	testkit.NoError(t, tw.WriteHeader(&tar.Header{Name: "dir/" + name, Typeflag: tar.TypeReg, Mode: 0o755, Size: int64(len(body))}))
	_, err := tw.Write([]byte(body))
	testkit.NoError(t, err)
	testkit.NoError(t, tw.Close())
	testkit.NoError(t, gz.Close())
	return out.Bytes()
}

func zipOf(t *testing.T, name, body string) []byte {
	t.Helper()
	var out bytes.Buffer
	zw := zip.NewWriter(&out)
	_, err := zw.Create("dir/")
	testkit.NoError(t, err)
	w, err := zw.Create("dir/" + name)
	testkit.NoError(t, err)
	_, err = w.Write([]byte(body))
	testkit.NoError(t, err)
	testkit.NoError(t, zw.Close())
	return out.Bytes()
}

// github serves a release with the given files and sums; a file named in broken answers 500.
type github struct {
	files  map[string][]byte
	sums   string
	broken map[string]bool
}

func (g *github) serve(t *testing.T) (*httptest.Server, Release) {
	t.Helper()
	mux := http.NewServeMux()
	var srv *httptest.Server
	mux.HandleFunc("/files/", func(w http.ResponseWriter, r *http.Request) {
		name := strings.TrimPrefix(r.URL.Path, "/files/")
		if g.broken[name] {
			http.Error(w, "no", http.StatusInternalServerError)
			return
		}
		if name == "SHA256SUMS" {
			_, _ = w.Write([]byte(g.sums))
			return
		}
		_, _ = w.Write(g.files[name])
	})
	srv = httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	r := Release{Tag: "v1.2.0", Page: "https://example.test/release"}
	for name := range g.files {
		r.Assets = append(r.Assets, Asset{Name: name, URL: srv.URL + "/files/" + name})
	}
	r.Assets = append(r.Assets, Asset{Name: "SHA256SUMS", URL: srv.URL + "/files/SHA256SUMS"})
	return srv, r
}

func sumLine(name string, data []byte) string {
	s := sha256.Sum256(data)
	return hex.EncodeToString(s[:]) + "  " + name + "\n"
}

func TestNewerComparesReleaseNumbersOnly(t *testing.T) {
	for _, c := range []struct {
		current, latest string
		want            bool
	}{
		{"v0.1.0", "v0.2.0", true}, {"v0.1.0", "v0.1.1", true}, {"v1.9.9", "v2.0.0", true}, {"0.1.0", "v0.1.1", true},
		{"v0.1.0", "v0.1.0", false}, {"v0.2.0", "v0.1.9", false}, {"v1.0.0", "v0.9.9", false},
		{"preview5", "v0.1.0", false}, {"dev", "v9.0.0", false}, {"v0.1.0", "nightly", false},
	} {
		testkit.Eq(t, c.current+" -> "+c.latest, Newer(c.current, c.latest), c.want)
	}
}

func TestLatestReadsTheNewestRelease(t *testing.T) {
	var path string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path = r.URL.Path
		_ = json.NewEncoder(w).Encode(Release{Tag: "v1.2.0", Page: "p", Assets: []Asset{{Name: "a", URL: "u"}}})
	}))
	t.Cleanup(srv.Close)
	c := Checker{Repo: "o/n", API: srv.URL, Client: srv.Client()}
	got := testkit.Must(c.Latest(ctx)).At(t)
	testkit.Eq(t, "release", [3]any{got.Tag, got.Assets[0].Name, path}, [3]any{"v1.2.0", "a", "/repos/o/n/releases/latest"})
}

func TestLatestReportsWhatGoesWrong(t *testing.T) {
	status := http.StatusOK
	body := "not json"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(srv.Close)
	c := Checker{Repo: "o/n", API: srv.URL}
	_, err := c.Latest(ctx)
	testkit.Fails(t, "bad json", err)
	status = http.StatusNotFound
	_, err = c.Latest(ctx)
	testkit.Fails(t, "not found", err)
	status, body = http.StatusOK, strings.Repeat("x", maxSums+10)
	_, err = c.Latest(ctx)
	testkit.Fails(t, "too large", err)
	_, err = Checker{Repo: "o/n", API: "http://127.0.0.1:1"}.Latest(ctx)
	testkit.Fails(t, "unreachable", err)
	_, err = Checker{Repo: "o/n", API: "://bad"}.Latest(ctx)
	testkit.Fails(t, "bad address", err)
	testkit.Eq(t, "the default API is GitHub", Checker{Client: http.DefaultClient}.client() == http.DefaultClient, true)
	_, err = Checker{Repo: "o/n", Client: &http.Client{Transport: failingTransport{}}}.Latest(ctx)
	testkit.Fails(t, "default base", err)
}

type failingTransport struct{}

func (failingTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	return nil, fmt.Errorf("offline: %s", r.URL.Host)
}

func installed(t *testing.T, goos, goarch string, archive []byte) (string, error) {
	t.Helper()
	name := archiveName("v1.2.0", goos, goarch)
	g := &github{files: map[string][]byte{name: archive}, sums: sumLine(name, archive)}
	srv, rel := g.serve(t)
	exe := filepath.Join(t.TempDir(), "ot-manager")
	testkit.NoError(t, os.WriteFile(exe, []byte("old program"), 0o755))
	err := Checker{Repo: "o/n", Client: srv.Client()}.Install(ctx, rel, goos, goarch, exe)
	got, _ := os.ReadFile(exe)
	return string(got), err
}

func TestInstallReplacesTheProgramAfterCheckingItsChecksum(t *testing.T) {
	got, err := installed(t, "linux", "amd64", tarGz(t, "ot-manager", "new program"))
	testkit.NoError(t, err)
	testkit.Eq(t, "tar.gz", got, "new program")
	got, err = installed(t, "windows", "amd64", zipOf(t, "ot-manager.exe", "new windows program"))
	testkit.NoError(t, err)
	testkit.Eq(t, "zip", got, "new windows program")
}

func TestInstallRefusesAnythingThatDoesNotCheckOut(t *testing.T) {
	pack := tarGz(t, "ot-manager", "new program")
	name := archiveName("v1.2.0", "linux", "amd64")
	cases := map[string]*github{
		"wrong checksum":   {files: map[string][]byte{name: pack}, sums: sumLine(name, []byte("other"))},
		"no checksum line": {files: map[string][]byte{name: pack}, sums: sumLine("other.tar.gz", pack)},
		"sums unreadable":  {files: map[string][]byte{name: pack}, sums: "", broken: map[string]bool{"SHA256SUMS": true}},
		"package missing":  {files: map[string][]byte{name: pack}, sums: sumLine(name, pack), broken: map[string]bool{name: true}},
	}
	for label, g := range cases {
		srv, rel := g.serve(t)
		exe := filepath.Join(t.TempDir(), "ot-manager")
		testkit.NoError(t, os.WriteFile(exe, []byte("old program"), 0o755))
		testkit.Fails(t, label, Checker{Repo: "o/n", Client: srv.Client()}.Install(ctx, rel, "linux", "amd64", exe))
		got, _ := os.ReadFile(exe)
		testkit.Eq(t, label+": the program is untouched", string(got), "old program")
	}
	_, err := installed(t, "darwin", "arm64", nil)
	testkit.Fails(t, "empty package", err)
	_, rel := (&github{files: map[string][]byte{}, sums: ""}).serve(t)
	testkit.ErrIs(t, "no package for the system", Checker{Repo: "o/n"}.Install(ctx, rel, "linux", "amd64", "x"), ErrNoPackage)
	g := &github{files: map[string][]byte{name: pack}, sums: sumLine(name, pack)}
	srv, rel := g.serve(t)
	rel.Assets = rel.Assets[:1]
	testkit.ErrIs(t, "no sums asset", Checker{Repo: "o/n", Client: srv.Client()}.Install(ctx, rel, "linux", "amd64", "x"), ErrNoPackage)
}

func TestExtractNeedsTheProgramInThePackage(t *testing.T) {
	_, err := extract(tarGz(t, "README.md", "x"), "p.tar.gz", "linux")
	testkit.ErrIs(t, "tar without the program", err, ErrNoPackage)
	_, err = extract(zipOf(t, "README.md", "x"), "p.zip", "windows")
	testkit.ErrIs(t, "zip without the program", err, ErrNoPackage)
	_, err = extract([]byte("not gzip"), "p.tar.gz", "linux")
	testkit.Fails(t, "not gzip", err)
	_, err = extract([]byte("not zip"), "p.zip", "windows")
	testkit.Fails(t, "not zip", err)
	var broken bytes.Buffer
	gz := gzip.NewWriter(&broken)
	_, _ = gz.Write([]byte("gzip but not tar, and not 512 bytes either"))
	testkit.NoError(t, gz.Close())
	_, err = extract(broken.Bytes(), "p.tar.gz", "linux")
	testkit.Fails(t, "gzip but not tar", err)
	var named bytes.Buffer
	zw := zip.NewWriter(&named)
	_, err = zw.Create("ot-manager/")
	testkit.NoError(t, err)
	testkit.NoError(t, zw.Close())
	_, err = extract(named.Bytes(), "p.zip", "linux")
	testkit.ErrIs(t, "a folder is not the program", err, ErrNoPackage)
}

func TestReplaceKeepsTheOldProgramWhenASwapFails(t *testing.T) {
	dir := t.TempDir()
	exe := filepath.Join(dir, "ot-manager")
	testkit.Fails(t, "the program is missing", replace(exe, []byte("new")))
	testkit.Fails(t, "the folder is missing", replace(filepath.Join(dir, "none", "x"), []byte("new")))
	testkit.NoError(t, os.WriteFile(exe, []byte("old"), 0o755))
	calls := 0
	rename = func(from, to string) error {
		calls++
		if calls == 2 {
			return errors.New("busy")
		}
		return os.Rename(from, to)
	}
	t.Cleanup(func() { rename = os.Rename })
	testkit.Fails(t, "second step", replace(exe, []byte("new")))
	got, _ := os.ReadFile(exe)
	testkit.Eq(t, "the old one is back", string(got), "old")
}

func TestExtractReportsAnUnreadableEntry(t *testing.T) {
	var out bytes.Buffer
	zw := zip.NewWriter(&out)
	w, err := zw.CreateRaw(&zip.FileHeader{Name: "ot-manager", Method: 99})
	testkit.NoError(t, err)
	_, err = w.Write([]byte("x"))
	testkit.NoError(t, err)
	testkit.NoError(t, zw.Close())
	_, err = extract(out.Bytes(), "p.zip", "linux")
	testkit.Fails(t, "unsupported method", err)
}

func TestAFolderNamedLikeTheProgramIsNotTheProgram(t *testing.T) {
	var out bytes.Buffer
	gz := gzip.NewWriter(&out)
	tw := tar.NewWriter(gz)
	testkit.NoError(t, tw.WriteHeader(&tar.Header{Name: "ot-manager/", Typeflag: tar.TypeDir, Mode: 0o755}))
	testkit.NoError(t, tw.WriteHeader(&tar.Header{Name: "ot-manager/ot-manager", Typeflag: tar.TypeReg, Mode: 0o755, Size: 3}))
	_, err := tw.Write([]byte("bin"))
	testkit.NoError(t, err)
	testkit.NoError(t, tw.Close())
	testkit.NoError(t, gz.Close())
	got, err := extract(out.Bytes(), "p.tar.gz", "linux")
	testkit.NoError(t, err)
	testkit.Eq(t, "the file inside", string(got), "bin")
}
