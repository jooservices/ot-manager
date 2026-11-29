package launcher

import (
	"errors"
	"path/filepath"
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func env(vars map[string]string) func(string) string { return func(k string) string { return vars[k] } }

func home(h string, err error) func() (string, error) {
	return func() (string, error) { return h, err }
}

func TestDataDirFollowsEachSystemsConvention(t *testing.T) {
	cases := []struct {
		name, goos string
		vars       map[string]string
		home       string
		want       string
	}{
		{"windows with AppData", "windows", map[string]string{"AppData": `C:\Users\An\AppData\Roaming`}, "", filepath.Join(`C:\Users\An\AppData\Roaming`, "OT Manager")},
		{"windows without AppData", "windows", nil, "/h", filepath.Join("/h", "AppData", "Roaming", "OT Manager")},
		{"linux with XDG", "linux", map[string]string{"XDG_DATA_HOME": "/x"}, "", filepath.Join("/x", "ot-manager")},
		{"linux without XDG", "linux", nil, "/h", filepath.Join("/h", ".local", "share", "ot-manager")},
		{"macOS", "darwin", map[string]string{"XDG_DATA_HOME": "/ignored"}, "/Users/an", filepath.Join("/Users/an", "Library", "Application Support", "OT Manager")},
		{"anything else", "freebsd", nil, "/h", filepath.Join("/h", ".local", "share", "ot-manager")},
	}
	for _, c := range cases {
		got := testkit.Must(DataDir(c.goos, env(c.vars), home(c.home, nil))).At(t)
		testkit.Eq(t, c.name, got, c.want)
	}
}

func TestDataDirNeedsAHomeFolderWhenNothingElseTellsWhere(t *testing.T) {
	_, err := DataDir("linux", env(nil), home("", errors.New("no home")))
	testkit.ErrIs(t, "error", err, ErrNoHome)
	_, err = DataDir("darwin", env(nil), home("", nil))
	testkit.ErrIs(t, "empty", err, ErrNoHome)
}
