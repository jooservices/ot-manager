package fileimport

import (
	"regexp"
	"strings"
)

const (
	attCode, attDate, attIn, attOut = 0, 2, 7, 8
	attGroup                        = 54
)

var recordCount = regexp.MustCompile(`\s*\(Tổng số records:.*\)\s*$`)

// attendanceScan accumulates what is found while the rows of the attendance report are read.
type attendanceScan struct {
	problems
	directory Directory
	unknown   ordered
	groups    ordered
	group     string
	seen      map[string]int
}

// groupTitle returns the department title when the row is a group heading: only the first cell is filled.
func groupTitle(row []any) (string, bool) {
	first := text(cell(row, 0))
	if first == "" || !emptyRow(row[1:]) {
		return "", false
	}
	return strings.TrimSpace(recordCount.ReplaceAllString(first, "")), true
}

func (s *attendanceScan) row(line int, row []any) {
	code := text(row[attCode])
	if code == "" {
		s.errorf("Dòng %d: thiếu Mã NV.", line)
	}
	if !validDate(row[attDate]) {
		s.errorf("Dòng %d: Ngày không hợp lệ.", line)
	}
	for _, k := range []int{attIn, attOut} {
		if !blank(row[k]) && !validAttendanceTime(row[k]) {
			s.errorf("Dòng %d: %s không phải giờ hợp lệ.", line, attendanceColumns[k])
		}
	}
	if code != "" && !s.directory.Codes[code] {
		s.unknown.add(code)
	}
	s.duplicate(line, code, row[attDate])
}

func validAttendanceTime(v any) bool {
	f, ok := number(v)
	return ok && f >= 0 && f <= 1
}

func (s *attendanceScan) duplicate(line int, code string, date any) {
	key := code + "|" + text(date)
	if first, seen := s.seen[key]; seen {
		s.warnf("Dòng %d: trùng Mã NV và ngày với dòng %d.", line, first)
		return
	}
	s.seen[key] = line
}

func scanAttendance(rows [][]any, dir Directory) Report {
	s := &attendanceScan{directory: dir, seen: map[string]int{}}
	var out []Row
	for i, raw := range rows {
		if emptyRow(raw) {
			continue
		}
		if title, ok := groupTitle(raw); ok {
			s.group = title
			s.groups.add(title)
			continue
		}
		row := normalize(raw, len(attendanceColumns))
		s.row(i+2, row)
		out = append(out, Row{Month: dayMonth(row[attDate]), Cells: append(row, s.group)})
	}
	if len(s.unknown.items) > 0 {
		s.warnf("%d Mã NV không có trong Nhân sự: %s.", len(s.unknown.items), list(s.unknown.items, 8))
	}
	if len(out) == 0 {
		s.errorf("File không có dòng dữ liệu.")
	}
	return Report{Errors: s.errors, Warnings: s.warnings, Rows: out, Groups: s.groups.items}
}
