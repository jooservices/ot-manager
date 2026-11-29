package web

import (
	"io/fs"
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func TestTheEmbeddedSiteHasAFileAtItsRoot(t *testing.T) {
	entries := testkit.Must(fs.ReadDir(FS(), ".")).At(t)
	testkit.Eq(t, "something is embedded", len(entries) > 0, true)
}
