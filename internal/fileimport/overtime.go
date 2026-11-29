package fileimport

import (
	"math"
	"sort"
	"time"

	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/textfold"
)

const (
	OTName, OTStatus, OTUnit, OTDate, OTStart, OTEnd, OTCreated = 1, 2, 3, 4, 5, 6, 11
	Approved                                                    = "Đã duyệt"
)

// span is one registration on a time line counted in minutes, to find registrations that overlap.
type span struct {
	start, end float64
	line       int
	name       string
	day        float64
}

// otScan accumulates what is found while the rows of the OT list are read.
type otScan struct {
	problems
	directory Directory
	unknown   ordered
	spans     map[string][]span
	order     []string
	late      int
	units     ordered
}

func (s *otScan) row(line int, row []any) {
	name := text(row[OTName])
	if name == "" {
		s.errorf("Dòng %d: thiếu Họ và Tên.", line)
	}
	if !validDate(row[OTDate]) {
		s.errorf("Dòng %d: Ngày đăng ký không hợp lệ.", line)
	}
	if !validDayTime(row[OTStart]) {
		s.errorf("Dòng %d: giờ Bắt đầu không hợp lệ.", line)
	}
	if !validDayTime(row[OTEnd]) {
		s.errorf("Dòng %d: giờ Kết thúc không hợp lệ.", line)
	}
	if text(row[OTStatus]) != Approved {
		s.warnf("Dòng %d: trạng thái “%s”, không phải Đã duyệt.", line, text(row[OTStatus]))
	}
	if unit := text(row[OTUnit]); unit != "" {
		s.units.add(unit)
	}
	s.person(line, name, row)
}

// person records what depends on who the row is for: unknown names, late registrations and overlaps.
func (s *otScan) person(line int, name string, row []any) {
	if name == "" {
		return
	}
	if !s.directory.Names[textfold.Fold(name)] {
		s.unknown.add(name)
	}
	day, dayOK := number(row[OTDate])
	if created, ok := number(row[OTCreated]); ok && dayOK && math.Floor(created) > day {
		s.late++
	}
	if sp, ok := makeSpan(line, name, row); ok {
		key := textfold.Fold(name)
		if _, seen := s.spans[key]; !seen {
			s.order = append(s.order, key)
		}
		s.spans[key] = append(s.spans[key], sp)
	}
}

func makeSpan(line int, name string, row []any) (span, bool) {
	day, ok1 := number(row[OTDate])
	from, ok2 := number(row[OTStart])
	to, ok3 := number(row[OTEnd])
	if !ok1 || !ok2 || !ok3 {
		return span{}, false
	}
	start := day*1440 + math.Round(timeOfDay(from)*1440)
	end := day*1440 + math.Round(timeOfDay(to)*1440)
	if end <= start {
		end += 1440
	}
	return span{start, end, line, name, day}, true
}

// overlaps warns about each registration that starts before the previous one of the same person ends.
func (s *otScan) overlaps() {
	for _, key := range s.order {
		spans := s.spans[key]
		sort.SliceStable(spans, func(a, b int) bool { return spans[a].start < spans[b].start })
		for k := 1; k < len(spans); k++ {
			if spans[k].start < spans[k-1].end {
				s.warnf("Dòng %d: đăng ký của %s trùng giờ với dòng %d (%s).", spans[k].line, spans[k].name, spans[k-1].line, formatDay(spans[k].day))
			}
		}
	}
}

func formatDay(serial float64) string {
	return time.Unix(int64(math.Floor(serial-25569))*86400, 0).UTC().Format("02/01/2006")
}

// summary adds the warnings that cover the whole file.
func (s *otScan) summary() {
	if len(s.unknown.items) > 0 {
		s.warnf("%d tên không có trong Nhân sự: %s.", len(s.unknown.items), list(s.unknown.items, 6))
	}
	if s.late > 0 {
		s.warnf("%d đăng ký nộp sau ngày OT.", s.late)
	}
}

func scanOvertime(rows [][]any, dir Directory) Report {
	s := &otScan{directory: dir, spans: map[string][]span{}}
	var out []Row
	blank := 0
	for i, raw := range rows {
		if emptyRow(raw) {
			blank++
			continue
		}
		row := normalize(raw, len(Columns(store.KindOvertime)))
		s.row(i+2, row)
		out = append(out, Row{Month: dayMonth(row[OTDate]), Cells: row})
	}
	s.overlaps()
	s.summary()
	if len(out) == 0 {
		s.errorf("File không có dòng dữ liệu.")
	}
	return Report{Errors: s.errors, Warnings: s.warnings, Rows: out, Units: s.units.items, Blank: blank}
}

// dayMonth is the month of a date cell, 0 when the cell is not a valid date.
func dayMonth(v any) int {
	if !validDate(v) {
		return 0
	}
	return monthOf(v.(float64))
}
