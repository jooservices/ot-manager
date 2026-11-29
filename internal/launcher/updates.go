package launcher

import (
	"context"

	"github.com/jooservices/ot-manager/internal/httpapi"
	"github.com/jooservices/ot-manager/internal/update"
)

// releases offers the newest published version to the page and installs it over the running program.
type releases struct{ o Options }

func (r releases) Check(ctx context.Context) (httpapi.Update, error) {
	latest, err := r.o.Updates.Latest(ctx)
	if err != nil {
		return httpapi.Update{}, err
	}
	return httpapi.Update{Current: r.o.Version, Latest: latest.Tag, Page: latest.Page, Newer: update.Newer(r.o.Version, latest.Tag)}, nil
}

func (r releases) Install(ctx context.Context) error {
	latest, err := r.o.Updates.Latest(ctx)
	if err != nil {
		return err
	}
	return r.o.Updates.Install(ctx, latest, r.o.GOOS, r.o.GOARCH, r.o.Exe)
}
