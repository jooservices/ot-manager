package fileimport

import (
	"fmt"
	"strings"
)

// layout says, for each column the application keeps, where the file has it: its index in the file's header,
// or -1 when the file does not have it (only an optional column may be absent).
type layout []int

// layoutOf finds every column of the header by its name, wherever it is. A column the application does not use
// is ignored, and the order of the columns does not matter; only a missing required column is an error.
func layoutOf(required, optional []string, first []any) (layout, []string, []string) {
	at := map[string]int{}
	header := make([]string, len(first))
	for i, v := range first {
		header[i] = text(v)
		if _, seen := at[header[i]]; !seen && header[i] != "" {
			at[header[i]] = i
		}
	}
	out := make(layout, 0, len(required)+len(optional))
	var missing []string
	for _, c := range required {
		i, ok := at[c]
		if !ok {
			missing = append(missing, c)
			i = -1
		}
		out = append(out, i)
	}
	for _, c := range optional {
		i, ok := at[c]
		if !ok {
			i = -1
		}
		out = append(out, i)
	}
	return out, missing, unused(header, required, optional)
}

// unused lists the columns of the header that the application does not use.
func unused(header, required, optional []string) []string {
	known := map[string]bool{}
	for _, c := range append(append([]string{}, required...), optional...) {
		known[c] = true
	}
	var out []string
	for _, h := range header {
		if h != "" && !known[h] {
			out = append(out, h)
		}
	}
	return out
}

// headerErrors says which required columns the file lacks.
func headerErrors(missing []string) []string {
	if len(missing) == 0 {
		return nil
	}
	return []string{fmt.Sprintf("Thiếu %d cột: %s.", len(missing), list(missing, 10))}
}

// remap puts the cells of a file row in the order the application keeps them; a column the file lacks is empty.
func (l layout) remap(row []any) []any {
	out := make([]any, len(l))
	for k, i := range l {
		out[k] = ""
		if i >= 0 {
			out[k] = cell(row, i)
		}
	}
	return out
}

// ignoredWarning tells the user which columns of the file are not used.
func ignoredWarning(columns []string) []string {
	if len(columns) == 0 {
		return nil
	}
	return []string{fmt.Sprintf("Bỏ qua %d cột không dùng: %s.", len(columns), strings.TrimSpace(list(columns, 6)))}
}
