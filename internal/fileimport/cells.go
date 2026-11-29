package fileimport

import (
	"math"
	"strconv"
	"strings"
	"time"
)

// Cell helpers. A cell is what the browser sent for it: a number, a string or nil.

func blank(v any) bool {
	s, isText := v.(string)
	return v == nil || (isText && s == "")
}

func number(v any) (float64, bool) {
	f, ok := v.(float64)
	return f, ok && !math.IsInf(f, 0) && !math.IsNaN(f)
}

func text(v any) string {
	switch x := v.(type) {
	case nil:
		return ""
	case string:
		return strings.TrimSpace(x)
	case float64:
		return strconv.FormatFloat(x, 'f', -1, 64)
	}
	return ""
}

// cell returns column k of the row, or nil when the row is shorter.
func cell(row []any, k int) any {
	if k >= len(row) {
		return nil
	}
	return row[k]
}

// normalize pads or cuts a row to n cells and turns every blank into "".
func normalize(row []any, n int) []any {
	out := make([]any, n)
	for k := range out {
		out[k] = ""
		if v := cell(row, k); !blank(v) {
			out[k] = v
		}
	}
	return out
}

func emptyRow(row []any) bool {
	for _, v := range row {
		if !blank(v) {
			return false
		}
	}
	return true
}

// validDate reports whether v is an Excel date serial from year 1982 on.
func validDate(v any) bool {
	f, ok := number(v)
	return ok && f >= 30000
}

// validDayTime reports whether v is a time: a fraction of a day, or a full date and time (Excel keeps both as
// numbers); only the part after the decimal point counts as the time of day.
func validDayTime(v any) bool {
	f, ok := number(v)
	return ok && f >= 0
}

// timeOfDay is the fraction of the day of a time cell.
func timeOfDay(f float64) float64 { return f - math.Floor(f) }

// monthOf returns year*100+month of an Excel date serial.
func monthOf(serial float64) int {
	t := time.Unix(int64(math.Floor(serial-25569))*86400, 0).UTC()
	return t.Year()*100 + int(t.Month())
}

// list joins at most n names and adds an ellipsis when there are more.
func list(items []string, n int) string {
	if len(items) <= n {
		return strings.Join(items, ", ")
	}
	return strings.Join(items[:n], ", ") + " …"
}

// ordered is a set that remembers the order of first insertion.
type ordered struct {
	seen  map[string]bool
	items []string
}

func (o *ordered) add(s string) {
	if o.seen == nil {
		o.seen = map[string]bool{}
	}
	if !o.seen[s] {
		o.seen[s] = true
		o.items = append(o.items, s)
	}
}

// Ticked says whether a cell holds a ticked box: a true value, a number other than 0, or a mark such as x, ✓ or "có".
func Ticked(v any) bool {
	switch x := v.(type) {
	case bool:
		return x
	case float64:
		return x != 0
	case string:
		return tickMarks[strings.ToLower(strings.TrimSpace(x))]
	}
	return false
}

// tickMarks are the texts that mean a box is ticked.
var tickMarks = map[string]bool{"x": true, "✓": true, "✔": true, "☑": true, "true": true, "yes": true, "y": true, "có": true, "co": true, "1": true}
