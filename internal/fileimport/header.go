package fileimport

import "fmt"

// headerErrors compares the first row of the file with the exact header the kind requires.
func headerErrors(expected []string, first []any) []string {
	header := make([]string, len(first))
	for i, v := range first {
		header[i] = text(v)
	}
	for len(header) > 0 && header[len(header)-1] == "" {
		header = header[:len(header)-1]
	}
	var errs []string
	missing, extra := difference(expected, header), difference(header, expected)
	if len(header) != len(expected) {
		errs = append(errs, fmt.Sprintf("File có %d cột, cần đúng %d cột.", len(header), len(expected)))
	}
	if len(missing) > 0 {
		errs = append(errs, fmt.Sprintf("Thiếu %d cột: %s.", len(missing), list(missing, 10)))
	}
	if len(extra) > 0 {
		errs = append(errs, fmt.Sprintf("Có %d cột lạ: %s.", len(extra), list(extra, 10)))
	}
	if len(missing) == 0 && len(extra) == 0 && len(header) == len(expected) {
		errs = append(errs, orderErrors(expected, header)...)
	}
	return errs
}

// difference returns the items of a that are not in b.
func difference(a, b []string) []string {
	in := make(map[string]bool, len(b))
	for _, s := range b {
		in[s] = true
	}
	var out []string
	for _, s := range a {
		if !in[s] {
			out = append(out, s)
		}
	}
	return out
}

// orderErrors reports the columns that are present but in the wrong place.
func orderErrors(expected, header []string) []string {
	var bad []string
	for i, c := range expected {
		if header[i] != c {
			bad = append(bad, fmt.Sprintf("cột %d phải là “%s” nhưng là “%s”", i+1, c, header[i]))
		}
	}
	if len(bad) == 0 {
		return nil
	}
	return []string{fmt.Sprintf("Sai thứ tự cột: %s.", list(bad, 5))}
}
