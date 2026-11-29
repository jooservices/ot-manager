package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/url"
	"strings"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/sample"
	"github.com/jooservices/ot-manager/internal/store"
)

// download is a route result that is sent as a file.
type download struct {
	name        string
	contentType string
	data        []byte
}

// failure is the JSON body of every error response.
type failure struct {
	Error string `json:"error"`
}

// statusOf maps an error to the status and the message shown to the user.
func statusOf(err error) (int, string) {
	switch {
	case directory.IsValidation(err):
		return http.StatusBadRequest, err.Error()
	case errors.Is(err, rules.ErrInvalid):
		return http.StatusBadRequest, "Quy tắc OT không hợp lệ: " + rules.Reason(err)
	case errors.Is(err, sample.ErrNeedDepartments):
		return http.StatusBadRequest, "Hãy nạp phòng ban mẫu trước khi nạp nhân sự mẫu."
	case errors.Is(err, store.ErrBadBackup):
		return http.StatusBadRequest, "File sao lưu không hợp lệ hoặc của phiên bản khác."
	case errors.Is(err, errUpdate):
		return http.StatusBadGateway, "Không cập nhật được: " + strings.TrimPrefix(err.Error(), errUpdate.Error()+": ")
	case errors.Is(err, store.ErrNotFound), errors.Is(err, sample.ErrUnknownPart):
		return http.StatusNotFound, "Không tìm thấy dữ liệu."
	case errors.Is(err, store.ErrConflict), errors.Is(err, store.ErrInUse):
		return http.StatusConflict, "Dữ liệu bị trùng hoặc đang được sử dụng."
	}
	return http.StatusInternalServerError, "Có lỗi xảy ra. Thử lại; nếu vẫn lỗi, khởi động lại ứng dụng."
}

func sendJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// serve turns a route into an http handler: JSON for a value, a file for a download, 204 for nil, and
// the mapped status for an error (unexpected errors are also logged).
func serve(logf func(string, ...any), h route) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		v, err := h(r)
		if errors.Is(err, context.Canceled) {
			return // the browser gave up on the request (for example, it moved to another page): nobody is waiting
		}
		if err != nil {
			status, msg := statusOf(err)
			if status == http.StatusInternalServerError {
				logf("%s %s: %v", r.Method, r.URL.Path, err)
			}
			sendJSON(w, status, failure{msg})
			return
		}
		switch v := v.(type) {
		case nil:
			w.WriteHeader(http.StatusNoContent)
		case download:
			w.Header().Set("Content-Type", v.contentType)
			w.Header().Set("Content-Disposition", "attachment; filename*=UTF-8''"+url.PathEscape(v.name))
			_, _ = w.Write(v.data)
		default:
			sendJSON(w, http.StatusOK, v)
		}
	}
}

// guard keeps the API to the local browser: the Host must be this machine and a request that changes
// data must come from this application's own pages.
func guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !localHost(r.Host) || !sameOrigin(r) {
			sendJSON(w, http.StatusForbidden, failure{"Yêu cầu không được phép."})
			return
		}
		next.ServeHTTP(w, r)
	})
}

func localHost(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = hostport // no port
	}
	host = strings.Trim(host, "[]")
	return host == "localhost" || host == "127.0.0.1" || host == "::1"
}

// sameOrigin accepts a safe method, a request with no Origin (not sent from a page) or one from the page's own host.
func sameOrigin(r *http.Request) bool {
	if r.Method == http.MethodGet || r.Method == http.MethodHead {
		return true
	}
	origin := r.Header.Get("Origin")
	return origin == "" || origin == "http://"+r.Host
}
