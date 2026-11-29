// Package export writes the monthly calculation as an Excel workbook with three sheets: the summary per person,
// the detail per registration and the rules that were applied.
package export

import (
	"bytes"
	"errors"
	"fmt"
	"math"
	"strconv"
	"strings"

	"github.com/xuri/excelize/v2"

	"github.com/jooservices/ot-manager/internal/calculation"
	"github.com/jooservices/ot-manager/internal/rules"
)

// Names of the sheets.
const (
	SheetSummary = "Tổng hợp"
	SheetDetail  = "Chi tiết"
	SheetRules   = "Quy tắc"
)

var summaryHeader = []any{
	"Mã NV", "Họ và Tên", "Phòng", "Lương giờ (đ)", "Số lần OT", "Giờ OT được tính", "Vượt ngày (giờ)", "Vượt tháng (giờ)",
	"Vượt năm (giờ)", "Giờ chịu thuế", "Tiền OT (đ)", "Tiền OT chịu thuế (đ)", "OT lũy kế năm (giờ)",
}

var detailHeader = []any{
	"Mã NV", "Họ và Tên", "Phòng", "Ngày", "Thứ", "Giờ duyệt", "Có mặt", "Giờ được tính", "Loại ngày", "Vượt ngày",
	"Vượt tháng", "Vượt năm", "Giờ chịu thuế", "Tiền OT (đ)", "Tiền OT chịu thuế (đ)", "Ghi chú",
}

var (
	weekdays  = [...]string{"Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"}
	typeNames = map[string]string{calculation.DayOrdinary: "Thường", calculation.DayRest: "Nghỉ", calculation.DayHoliday: "Lễ"}
)

// hours turns minutes into hours with two decimals, as the screens show them.
func hours(minutes int) float64 { return math.Round(float64(minutes)/60*100) / 100 }

// vnDate turns 2026-07-01 into 01/07/2026.
func vnDate(iso string) string { return iso[8:10] + "/" + iso[5:7] + "/" + iso[:4] }

func summaryRows(r calculation.Report) [][]any {
	rows := [][]any{summaryHeader}
	for _, s := range r.Summary {
		rows = append(rows, []any{
			s.Code, s.Name, s.DeptName, s.Hourly, s.Count, hours(s.Minutes), hours(s.DayExcess), hours(s.MonthExcess),
			hours(s.YearExcess), hours(s.Taxable), s.Money, s.TaxMoney, hours(s.YearToDate),
		})
	}
	return rows
}

func detailRows(r calculation.Report) [][]any {
	rows := [][]any{detailHeader}
	for _, d := range r.Details {
		present := ""
		if d.PresentFrom != "" {
			present = d.PresentFrom + "–" + d.PresentTo
		}
		types := make([]string, len(d.Types))
		for i, t := range d.Types {
			types[i] = typeNames[t]
		}
		rows = append(rows, []any{
			d.Code, d.Name, d.DeptName, vnDate(d.Day), weekdays[d.Weekday], d.Start + "–" + d.End, present, hours(d.Minutes),
			strings.Join(types, ", "), hours(d.DayExcess), hours(d.MonthExcess), hours(d.YearExcess), hours(d.Taxable), d.Money, d.TaxMoney, d.Note,
		})
	}
	return rows
}

// number writes a coefficient the Vietnamese way, with a decimal comma.
func number(f float64) string {
	return strings.Replace(strconv.FormatFloat(f, 'f', -1, 64), ".", ",", 1)
}

func coefficients(c [4]float64) string {
	return number(c[0]) + " | " + number(c[1]) + " | " + number(c[2]) + " | " + number(c[3])
}

func rulesRows(s rules.Settings) [][]any {
	return [][]any{
		{"Quy tắc OT đang dùng", ""},
		{"Mốc OT ngày thường (giờ)", s.DayCapHours.Ordinary},
		{"Mốc OT ngày nghỉ (giờ)", s.DayCapHours.Rest},
		{"Mốc OT ngày lễ (giờ)", s.DayCapHours.Holiday},
		{"Mốc OT tháng (giờ)", s.MonthCapHours},
		{"Mốc OT năm (giờ)", s.YearCapHours},
		{"Giờ chuẩn mỗi tháng (chia lương giờ)", s.StandardHours},
		{"Hệ số: 6h–22h | 22h–24h có OT ngày | 22h–24h không OT ngày | 0h–6h", ""},
		{typeNames[calculation.DayOrdinary], coefficients(s.Coefficients.Ordinary)},
		{typeNames[calculation.DayRest], coefficients(s.Coefficients.Rest)},
		{typeNames[calculation.DayHoliday], coefficients(s.Coefficients.Holiday)},
	}
}

type sheet struct {
	name   string
	rows   [][]any
	widths []float64
}

// column returns the letter of the n-th column (1 = A) for the columns used here (up to Z).
func column(n int) string { return string(rune('A' + n - 1)) }

// write fills a sheet. Errors of the single calls are joined, so one failure anywhere is reported.
func write(f *excelize.File, s sheet, bold int) error {
	errs := []error{}
	for i, row := range s.rows {
		errs = append(errs, f.SetSheetRow(s.name, "A"+strconv.Itoa(i+1), &row))
	}
	for i, w := range s.widths {
		errs = append(errs, f.SetColWidth(s.name, column(i+1), column(i+1), w))
	}
	errs = append(errs, f.SetRowStyle(s.name, 1, 1, bold))
	return errors.Join(errs...)
}

// create adds the sheet to the file: the first one renames the default sheet.
func create(f *excelize.File, i int, name string) error {
	if i == 0 {
		return f.SetSheetName(f.GetSheetName(0), name)
	}
	_, err := f.NewSheet(name)
	return err
}

// build writes the sheets into a new workbook.
func build(sheets []sheet) ([]byte, error) {
	f := excelize.NewFile()
	defer func() { _ = f.Close() }()
	bold, styleErr := f.NewStyle(&excelize.Style{Font: &excelize.Font{Bold: true}})
	errs := []error{styleErr}
	for i, s := range sheets {
		if err := create(f, i, s.name); err != nil {
			return nil, err
		}
		errs = append(errs, write(f, s, bold))
	}
	var out bytes.Buffer
	errs = append(errs, f.Write(&out))
	return out.Bytes(), errors.Join(errs...)
}

// Workbook returns the .xlsx file of a report calculated with the given rules.
func Workbook(r calculation.Report, s rules.Settings) ([]byte, error) {
	return build([]sheet{
		{SheetSummary, summaryRows(r), []float64{10, 24, 24, 13, 10, 16, 14, 14, 14, 13, 14, 20, 18}},
		{SheetDetail, detailRows(r), []float64{10, 24, 24, 12, 10, 14, 14, 13, 12, 10, 11, 10, 13, 14, 20, 40}},
		{SheetRules, rulesRows(s), []float64{60, 30}},
	})
}

// Filename is the name offered for the download, for example Tinh-OT-2026-07.xlsx.
func Filename(month int) string { return fmt.Sprintf("Tinh-OT-%d-%02d.xlsx", month/100, month%100) }
