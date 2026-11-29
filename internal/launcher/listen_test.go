package launcher

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/jooservices/ot-manager/internal/testkit"
)

func TestListenUsesThePreferredPortThenAnyFreeOne(t *testing.T) {
	first := testkit.Must(Listen(0)).At(t)
	defer func() { _ = first.Close() }()
	port := first.Addr().(*net.TCPAddr).Port
	testkit.Eq(t, "loopback only", first.Addr().(*net.TCPAddr).IP.String(), "127.0.0.1")
	second := testkit.Must(Listen(port)).At(t)
	defer func() { _ = second.Close() }()
	testkit.Eq(t, "another port when taken", second.Addr().(*net.TCPAddr).Port != port, true)
}

func serving(t *testing.T, body string) string {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(body)) }))
	t.Cleanup(srv.Close)
	return srv.URL
}

func TestRunningRecognisesAHealthyInstance(t *testing.T) {
	testkit.Eq(t, "healthy", Running(context.Background(), http.DefaultClient, serving(t, `{"status":"ok"}`)), true)
	testkit.Eq(t, "other status", Running(context.Background(), http.DefaultClient, serving(t, `{"status":"down"}`)), false)
	testkit.Eq(t, "not json", Running(context.Background(), http.DefaultClient, serving(t, `hello`)), false)
}

func TestRunningIsFalseWhenNothingAnswers(t *testing.T) {
	l := testkit.Must(net.Listen("tcp", "127.0.0.1:0")).At(t)
	addr := l.Addr().String()
	testkit.NoError(t, l.Close())
	testkit.Eq(t, "refused", Running(context.Background(), http.DefaultClient, "http://"+addr), false)
	testkit.Eq(t, "bad url", Running(context.Background(), http.DefaultClient, "http://[::1"), false)
}
