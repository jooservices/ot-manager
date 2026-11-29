package launcher

import (
	"errors"
	"strings"
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func TestTheBrowserIsOpenedTheWayEachSystemDoesIt(t *testing.T) {
	for goos, want := range map[string]string{
		"darwin": "open http://x", "windows": "rundll32 url.dll,FileProtocolHandler http://x", "linux": "xdg-open http://x",
	} {
		var got string
		run := func(name string, args ...string) error { got = name + " " + strings.Join(args, " "); return nil }
		testkit.NoError(t, OpenBrowser(goos, "http://x", run))
		testkit.Eq(t, goos, got, want)
	}
}

func TestOpenBrowserReturnsTheStartError(t *testing.T) {
	boom := errors.New("no browser")
	err := OpenBrowser("linux", "http://x", func(string, ...string) error { return boom })
	testkit.ErrIs(t, "start", err, boom)
}
