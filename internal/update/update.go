// Package update finds the latest release of the application on GitHub and installs it over the running program.
// The data lives in its own folder and file, so replacing the program never touches it.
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
	"io"
	"net/http"
	"os"
	"path"
	"regexp"
	"strconv"
	"strings"
)

// Limits on what is downloaded: the checksums are small, a packaged program is a few megabytes.
const (
	maxSums    = 1 << 20
	maxPackage = 200 << 20
)

// Release is a published version and the files it carries.
type Release struct {
	Tag    string  `json:"tag_name"`
	Page   string  `json:"html_url"`
	Assets []Asset `json:"assets"`
}

// Asset is one file of a release.
type Asset struct {
	Name string `json:"name"`
	URL  string `json:"browser_download_url"`
}

// Checker asks a GitHub repository for its releases and installs one.
type Checker struct {
	Repo   string       // "owner/name"
	API    string       // base address of the GitHub API; https://api.github.com when empty
	Client *http.Client // http.DefaultClient when nil
}

func (c Checker) client() *http.Client {
	if c.Client == nil {
		return http.DefaultClient
	}
	return c.Client
}

func (c Checker) get(ctx context.Context, url string, limit int64) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	resp, err := c.client().Do(req)
	if err != nil {
		return nil, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s: %s", url, resp.Status)
	}
	// A read that breaks off leaves a short body, which fails the checksum or the JSON, so its error is not needed.
	data, _ := io.ReadAll(io.LimitReader(resp.Body, limit+1))
	if int64(len(data)) > limit {
		return nil, fmt.Errorf("%s: larger than %d bytes", url, limit)
	}
	return data, nil
}

// Latest is the newest published release.
func (c Checker) Latest(ctx context.Context) (Release, error) {
	base := c.API
	if base == "" {
		base = "https://api.github.com"
	}
	data, err := c.get(ctx, base+"/repos/"+c.Repo+"/releases/latest", maxSums)
	if err != nil {
		return Release{}, err
	}
	var r Release
	return r, json.Unmarshal(data, &r)
}

var semver = regexp.MustCompile(`^v?(\d+)\.(\d+)\.(\d+)$`)

func parts(v string) ([3]int, bool) {
	m := semver.FindStringSubmatch(v)
	if m == nil {
		return [3]int{}, false
	}
	var out [3]int
	for i := range out {
		out[i], _ = strconv.Atoi(m[i+1]) // the pattern allows only digits
	}
	return out, true
}

// Newer says whether latest is a later version than current. A current version that is not a release number
// (a development or trial build) is never offered an update, so that it is not replaced by an older release.
func Newer(current, latest string) bool {
	have, ok1 := parts(current)
	want, ok2 := parts(latest)
	if !ok1 || !ok2 {
		return false
	}
	for i := range have {
		if want[i] != have[i] {
			return want[i] > have[i]
		}
	}
	return false
}

// archiveName is the file of a release that holds the program for a system.
func archiveName(tag, goos, goarch string) string {
	ext := ".tar.gz"
	if goos == "windows" {
		ext = ".zip"
	}
	return fmt.Sprintf("ot-manager_%s_%s_%s%s", tag, goos, goarch, ext)
}

func (r Release) asset(name string) (Asset, bool) {
	for _, a := range r.Assets {
		if a.Name == name {
			return a, true
		}
	}
	return Asset{}, false
}

// checksum finds the SHA-256 of a file in the text of SHA256SUMS ("hash  name" per line).
func checksum(sums []byte, name string) (string, bool) {
	for _, line := range strings.Split(string(sums), "\n") {
		f := strings.Fields(line)
		if len(f) == 2 && strings.TrimPrefix(f[1], "*") == name {
			return strings.ToLower(f[0]), true
		}
	}
	return "", false
}

// ErrNoPackage is returned when a release has no program for this system.
var ErrNoPackage = errors.New("the release has no package for this system")

// ErrBadChecksum is returned when the downloaded package is not the one the release published.
var ErrBadChecksum = errors.New("the package does not match its published checksum")

// Install downloads the program of a release for the given system, checks its checksum, and puts it in place of exe.
func (c Checker) Install(ctx context.Context, r Release, goos, goarch, exe string) error {
	name := archiveName(r.Tag, goos, goarch)
	pack, ok := r.asset(name)
	sums, hasSums := r.asset("SHA256SUMS")
	if !ok || !hasSums {
		return fmt.Errorf("%w: %s", ErrNoPackage, name)
	}
	list, err := c.get(ctx, sums.URL, maxSums)
	if err != nil {
		return err
	}
	want, found := checksum(list, name)
	if !found {
		return fmt.Errorf("%w: no checksum for %s", ErrBadChecksum, name)
	}
	data, err := c.get(ctx, pack.URL, maxPackage)
	if err != nil {
		return err
	}
	sum := sha256.Sum256(data)
	if hex.EncodeToString(sum[:]) != want {
		return ErrBadChecksum
	}
	program, err := extract(data, name, goos)
	if err != nil {
		return err
	}
	return replace(exe, program)
}

// extract takes the program out of a package: the file named ot-manager (ot-manager.exe on Windows).
func extract(data []byte, archive, goos string) ([]byte, error) {
	want := "ot-manager"
	if goos == "windows" {
		want += ".exe"
	}
	if strings.HasSuffix(archive, ".zip") {
		return fromZip(data, want)
	}
	return fromTar(data, want)
}

// fromZip reads the file called want out of a zip.
func fromZip(data []byte, want string) ([]byte, error) {
	z, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return nil, err
	}
	for _, f := range z.File {
		if path.Base(f.Name) == want && !f.FileInfo().IsDir() {
			in, err := f.Open()
			if err != nil {
				return nil, err
			}
			defer func() { _ = in.Close() }()
			return io.ReadAll(io.LimitReader(in, maxPackage))
		}
	}
	return nil, fmt.Errorf("%w: %s is not in the package", ErrNoPackage, want)
}

// fromTar reads the file called want out of a gzipped tar.
func fromTar(data []byte, want string) ([]byte, error) {
	gz, err := gzip.NewReader(bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	tr := tar.NewReader(gz)
	for {
		h, err := tr.Next()
		if errors.Is(err, io.EOF) {
			return nil, fmt.Errorf("%w: %s is not in the package", ErrNoPackage, want)
		}
		if err != nil {
			return nil, err
		}
		if path.Base(h.Name) == want && h.Typeflag == tar.TypeReg {
			return io.ReadAll(io.LimitReader(tr, maxPackage))
		}
	}
}

// rename is os.Rename; tests replace it to make the second step fail.
var rename = os.Rename

// replace writes the new program next to the old one and swaps them. A running program cannot be overwritten on
// Windows but can be renamed, so the old one is moved aside first; on every system the old one is kept as .old
// until the next update.
func replace(exe string, program []byte) error {
	next := exe + ".new"
	if err := os.WriteFile(next, program, 0o755); err != nil {
		return err
	}
	old := exe + ".old"
	_ = os.Remove(old)
	if err := rename(exe, old); err != nil {
		_ = os.Remove(next)
		return err
	}
	if err := rename(next, exe); err != nil {
		return errors.Join(err, rename(old, exe))
	}
	return nil
}
