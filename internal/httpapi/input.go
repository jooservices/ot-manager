package httpapi

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/store"
)

const (
	maxJSON   = 64 << 20  // a month of attendance rows is a few megabytes
	maxBackup = 512 << 20 // a backup file
)

var errBadRequest = directory.ValidationError("Dữ liệu gửi lên không hợp lệ.")

// body decodes the JSON body of a request into T.
func body[T any](r *http.Request) (T, error) {
	var v T
	dec := json.NewDecoder(http.MaxBytesReader(nil, r.Body, maxJSON))
	if err := dec.Decode(&v); err != nil {
		return v, errBadRequest
	}
	return v, nil
}

// rawBody reads the whole body, at most maxBackup bytes.
func rawBody(r *http.Request) ([]byte, error) {
	data, err := io.ReadAll(http.MaxBytesReader(nil, r.Body, maxBackup))
	if err != nil {
		return nil, errBadRequest
	}
	return data, nil
}

// pathID reads the numeric {id} of the path; anything else is "not found".
func pathID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		return 0, store.ErrNotFound
	}
	return id, nil
}

// kindOf maps {kind} in the path to a file kind.
func kindOf(r *http.Request) (store.Kind, error) {
	switch r.PathValue("kind") {
	case "ot":
		return store.KindOvertime, nil
	case "bcc":
		return store.KindAttendance, nil
	}
	return "", store.ErrNotFound
}

// monthParam reads ?month=YYYYMM; absent means 0, "the latest".
func monthParam(r *http.Request) (int, error) {
	raw := r.URL.Query().Get("month")
	if raw == "" || raw == "0" {
		return 0, nil
	}
	m, err := strconv.Atoi(raw)
	if err != nil || m < 190001 || m%100 < 1 || m%100 > 12 {
		return 0, errBadRequest
	}
	return m, nil
}

// employeeFilter reads ?emp=1,2,3: the employees the person filtered to. Absent means everyone; present but empty means nobody.
func employeeFilter(r *http.Request) (map[int64]bool, bool) {
	if !r.URL.Query().Has("emp") {
		return nil, false
	}
	ids := map[int64]bool{}
	for _, part := range strings.Split(r.URL.Query().Get("emp"), ",") {
		if id, err := strconv.ParseInt(strings.TrimSpace(part), 10, 64); err == nil {
			ids[id] = true
		}
	}
	return ids, true
}

// decodeRows turns stored rows into their cells.
func decodeRows(rows []store.Row) ([][]any, error) {
	out := make([][]any, len(rows))
	for i, row := range rows {
		if err := json.Unmarshal([]byte(row.Data), &out[i]); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// conflictsOf lists the rows for which a later import offered other content.
func conflictsOf(rows []store.Row) ([]rowConflict, error) {
	out := []rowConflict{}
	for i, row := range rows {
		if row.Conflict == "" {
			continue
		}
		c := rowConflict{Index: i, ID: row.ID}
		if err := json.Unmarshal([]byte(row.Conflict), &c.Offered); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, nil
}

func errIsNotFound(err error) bool { return errors.Is(err, store.ErrNotFound) }
