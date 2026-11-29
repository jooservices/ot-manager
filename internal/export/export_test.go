package export

import (
	"bytes"
	"testing"

	"github.com/xuri/excelize/v2"

	"github.com/jooservices/ot-manager/internal/calculation"
	"github.com/jooservices/ot-manager/internal/rules"
	"github.com/jooservices/ot-manager/internal/testkit"
)

func report() calculation.Report {
	return calculation.Report{
		Month: 202607,
		Summary: []calculation.SummaryRow{{
			Code: "BTR001", Name: "Đặng Thu Hoa", DeptName: "Bảo trì", Hourly: 100000, Count: 1, Minutes: 150, Taxable: 30,
			DayExcess: 30, Money: 375000, TaxMoney: 75000, YearToDate: 90,
		}},
		Details: []calculation.DetailRow{
			{Code: "BTR001", Name: "Đặng Thu Hoa", DeptName: "Bảo trì", Day: "2026-07-01", Weekday: 3, Start: "17:30", End: "20:00", PresentFrom: "17:00", PresentTo: "20:30", Minutes: 150, Types: []string{"ordinary", "holiday"}, Money: 375000, Note: "Đủ giờ duyệt"},
			{Name: "Người Lạ", Day: "2026-07-05", Weekday: 0, Start: "09:00", End: "10:00", Note: "Không tìm thấy nhân sự", Types: []string{}},
		},
	}
}

func open(t *testing.T, data []byte) *excelize.File {
	t.Helper()
	f := testkit.Must(excelize.OpenReader(bytes.NewReader(data))).At(t)
	t.Cleanup(func() { _ = f.Close() })
	return f
}

func cell(t *testing.T, f *excelize.File, sheet, ref string) string {
	t.Helper()
	return testkit.Must(f.GetCellValue(sheet, ref)).At(t)
}

func TestWorkbookHasThreeSheets(t *testing.T) {
	f := open(t, testkit.Must(Workbook(report(), rules.Default())).At(t))
	testkit.Eq(t, "sheets", f.GetSheetList()[0]+"|"+f.GetSheetList()[1]+"|"+f.GetSheetList()[2], SheetSummary+"|"+SheetDetail+"|"+SheetRules)
	testkit.Eq(t, "count", len(f.GetSheetList()), 3)
}

func TestSummarySheet(t *testing.T) {
	f := open(t, testkit.Must(Workbook(report(), rules.Default())).At(t))
	testkit.Eq(t, "header", cell(t, f, SheetSummary, "B1"), "Họ và Tên")
	testkit.Eq(t, "code", cell(t, f, SheetSummary, "A2"), "BTR001")
	testkit.Eq(t, "hours", cell(t, f, SheetSummary, "F2"), "2.5")
	testkit.Eq(t, "money", cell(t, f, SheetSummary, "K2"), "375000")
	testkit.Eq(t, "year to date", cell(t, f, SheetSummary, "M2"), "1.5")
}

func TestDetailSheet(t *testing.T) {
	f := open(t, testkit.Must(Workbook(report(), rules.Default())).At(t))
	testkit.Eq(t, "date and weekday", cell(t, f, SheetDetail, "D2")+" "+cell(t, f, SheetDetail, "E2"), "01/07/2026 Thứ tư")
	testkit.Eq(t, "window and presence", cell(t, f, SheetDetail, "F2")+" "+cell(t, f, SheetDetail, "G2"), "17:30–20:00 17:00–20:30")
	testkit.Eq(t, "types", cell(t, f, SheetDetail, "I2"), "Thường, Lễ")
	testkit.Eq(t, "no presence", cell(t, f, SheetDetail, "G3"), "")
	testkit.Eq(t, "sunday", cell(t, f, SheetDetail, "E3"), "Chủ nhật")
	testkit.Eq(t, "note", cell(t, f, SheetDetail, "P3"), "Không tìm thấy nhân sự")
}

func TestRulesSheet(t *testing.T) {
	f := open(t, testkit.Must(Workbook(report(), rules.Default())).At(t))
	testkit.Eq(t, "ordinary cap", cell(t, f, SheetRules, "B2"), "4.75")
	testkit.Eq(t, "year cap", cell(t, f, SheetRules, "B6"), "200")
	testkit.Eq(t, "ordinary coefficients", cell(t, f, SheetRules, "B9"), "1,5 | 2,1 | 2 | 2")
	testkit.Eq(t, "holiday coefficients", cell(t, f, SheetRules, "B11"), "3 | 3,9 | 3,9 | 3,9")
}

func TestAnEmptyReportStillMakesAWorkbook(t *testing.T) {
	f := open(t, testkit.Must(Workbook(calculation.Report{}, rules.Default())).At(t))
	testkit.Eq(t, "header only", cell(t, f, SheetSummary, "A1"), "Mã NV")
	testkit.Eq(t, "no rows", cell(t, f, SheetSummary, "A2"), "")
}

func TestASheetNameTheFormatRefusesIsAnError(t *testing.T) {
	_, err := build([]sheet{{name: "a/b"}})
	testkit.Fails(t, "first sheet", err)
	_, err = build([]sheet{{name: "ok"}, {name: "a/b"}})
	testkit.Fails(t, "later sheet", err)
}

func TestWritingToAMissingSheetIsAnError(t *testing.T) {
	f := excelize.NewFile()
	err := write(f, sheet{name: "missing", rows: [][]any{{1}}, widths: []float64{10}}, 0)
	testkit.Fails(t, "missing sheet", err)
}

func TestFilename(t *testing.T) {
	testkit.Eq(t, "name", Filename(202607), "Tinh-OT-2026-07.xlsx")
}
