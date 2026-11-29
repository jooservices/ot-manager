package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"time"
)

// Update says which version runs, which is the newest published, and where its notes are.
type Update struct {
	Current string `json:"current"`
	Latest  string `json:"latest"`
	Newer   bool   `json:"newer"`
	Page    string `json:"page"`
}

// Updater looks for a newer release and installs it over the running program.
type Updater interface {
	Check(ctx context.Context) (Update, error)
	Install(ctx context.Context) error
}

// errUpdate marks a failure to look for or install a release; the page shows its reason.
var errUpdate = errors.New("update")

func (a *api) checkUpdate(r *http.Request) (any, error) {
	u, err := a.Updater.Check(r.Context())
	if err != nil {
		return nil, fmt.Errorf("%w: không kết nối được GitHub (%v)", errUpdate, err)
	}
	return u, nil
}

// installUpdate installs the newest release and, once the answer is sent, restarts the application on it.
func (a *api) installUpdate(r *http.Request) (any, error) {
	u, err := a.Updater.Check(r.Context())
	if err != nil {
		return nil, fmt.Errorf("%w: không kết nối được GitHub (%v)", errUpdate, err)
	}
	if !u.Newer {
		return nil, fmt.Errorf("%w: đang dùng bản mới nhất", errUpdate)
	}
	if err := a.Updater.Install(r.Context()); err != nil {
		return nil, fmt.Errorf("%w: %v", errUpdate, err)
	}
	time.AfterFunc(300*time.Millisecond, a.Restart)
	return u, nil
}
