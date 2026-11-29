package launcher

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"strconv"
	"time"
)

// DefaultPort is tried first so the address stays the same between runs; any free port is used when it is taken.
const DefaultPort = 47831

// Listen binds the loopback interface only, on the preferred port or else on a free one.
func Listen(preferred int) (net.Listener, error) {
	ln, err := net.Listen("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(preferred)))
	if err == nil {
		return ln, nil
	}
	return net.Listen("tcp", "127.0.0.1:0")
}

// health is what the API answers on /api/health.
type health struct {
	Status string `json:"status"`
}

// Running reports whether an OT Manager already answers on the address, so a second start only opens the browser.
func Running(ctx context.Context, client *http.Client, base string) bool {
	ctx, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"/api/health", nil)
	if err != nil {
		return false
	}
	resp, err := client.Do(req)
	if err != nil {
		return false
	}
	defer func() { _ = resp.Body.Close() }()
	var h health
	return json.NewDecoder(resp.Body).Decode(&h) == nil && h.Status == "ok"
}
