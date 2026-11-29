package httpapi

import (
	"context"
	"errors"
	"net/http"
	"testing"
	"time"

	"github.com/jooservices/ot-manager/internal/testkit"
)

// fakeUpdater answers like GitHub would: a newer version, or an error.
type fakeUpdater struct {
	update     Update
	checkErr   error
	installed  bool
	installErr error
}

func (f *fakeUpdater) Check(context.Context) (Update, error) { return f.update, f.checkErr }
func (f *fakeUpdater) Install(context.Context) error {
	f.installed = f.installErr == nil
	return f.installErr
}

func TestTheUpdateCheckReportsTheNewestRelease(t *testing.T) {
	e := newEnv(t)
	e.updater.update = Update{Current: "v0.1.0", Latest: "v0.2.0", Newer: true, Page: "https://example.test/r"}
	got := decode[Update](t, e.call("GET", "/api/update", nil))
	testkit.Eq(t, "update", got, e.updater.update)
	e.updater.checkErr = errors.New("offline")
	testkit.Eq(t, "offline", e.status("GET", "/api/update", nil), http.StatusBadGateway)
}

func TestInstallingAnUpdateRestartsTheApplication(t *testing.T) {
	e := newEnv(t)
	e.updater.update = Update{Current: "v0.1.0", Latest: "v0.2.0", Newer: true}
	testkit.Eq(t, "status", e.status("POST", "/api/update", nil), http.StatusOK)
	testkit.Eq(t, "installed", e.updater.installed, true)
	deadline := time.Now().Add(3 * time.Second)
	for !e.restarted.Load() && time.Now().Before(deadline) {
		time.Sleep(10 * time.Millisecond)
	}
	testkit.Eq(t, "restarted", e.restarted.Load(), true)
}

func TestNothingIsInstalledWhenItCannotOrNeedNotBe(t *testing.T) {
	e := newEnv(t)
	e.updater.update = Update{Current: "v0.2.0", Latest: "v0.2.0"}
	testkit.Eq(t, "already newest", e.status("POST", "/api/update", nil), http.StatusBadGateway)
	e.updater.update.Newer = true
	e.updater.installErr = errors.New("checksum")
	testkit.Eq(t, "install fails", e.status("POST", "/api/update", nil), http.StatusBadGateway)
	e.updater.checkErr = errors.New("offline")
	testkit.Eq(t, "offline", e.status("POST", "/api/update", nil), http.StatusBadGateway)
	testkit.Eq(t, "nothing restarted", e.restarted.Load(), false)
}
