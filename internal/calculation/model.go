// Package calculation turns the stored directory, rules and imported Excel rows into the figures the screens
// show: the summary per person, the detail per registration with its segments, the data-quality findings and
// the totals. The arithmetic itself lives in package overtime; this package prepares its input and shapes its output.
package calculation

// Kinds of day, as sent to the screens.
const (
	DayOrdinary = "ordinary"
	DayRest     = "rest"
	DayHoliday  = "holiday"
)

// Report is everything the calculation screens need for one month.
type Report struct {
	Month        int               `json:"month"`        // year*100+month; 0 when there is no data
	Months       []int             `json:"months"`       // months present in the loaded files
	FirstDay     string            `json:"firstDay"`     // earliest date of the loaded data (ISO), "" when none
	KPI          KPI               `json:"kpi"`          //
	Quality      Quality           `json:"quality"`      //
	Summary      []SummaryRow      `json:"summary"`      // one row per person
	Details      []DetailRow       `json:"details"`      // one row per registration of the month
	Unregistered []UnregisteredRow `json:"unregistered"` // presence outside normal hours with no registration
}

// KPI holds the totals of the month, minutes and money.
type KPI struct {
	Minutes    int   `json:"minutes"`
	Taxable    int   `json:"taxable"`
	Money      int64 `json:"money"`
	TaxMoney   int64 `json:"taxMoney"`
	Registered int   `json:"registered"` // registrations of the month
}

// Quality counts what needs a look before the figures are trusted.
type Quality struct {
	NoSalary     int `json:"noSalary"`
	Unmatched    int `json:"unmatched"`
	Late         int `json:"late"`
	Unregistered int `json:"unregistered"`
}

// SummaryRow is the month of one person. Year is the running total of paid minutes from the first loaded month of that year.
type SummaryRow struct {
	EmployeeID  int64  `json:"employeeId"`
	Code        string `json:"code"`
	Name        string `json:"name"`
	DeptID      int64  `json:"deptId"`
	DeptName    string `json:"deptName"`
	Hourly      int64  `json:"hourly"`
	Count       int    `json:"count"`
	Minutes     int    `json:"minutes"`
	DayExcess   int    `json:"dayExcess"`
	MonthExcess int    `json:"monthExcess"`
	YearExcess  int    `json:"yearExcess"`
	Taxable     int    `json:"taxable"`
	Money       int64  `json:"money"`
	TaxMoney    int64  `json:"taxMoney"`
	YearToDate  int    `json:"yearToDate"`
	// PendingMinutes and PendingMoney are what the unapproved overtime without clocking of the month would add; they
	// are not in the figures above.
	PendingMinutes int   `json:"pendingMinutes"`
	PendingMoney   int64 `json:"pendingMoney"`
}

// DetailRow is one registration and how it was paid.
type DetailRow struct {
	Index       int          `json:"index"`
	EmployeeID  int64        `json:"employeeId"` // 0 when the name matches nobody
	Code        string       `json:"code"`
	Name        string       `json:"name"`
	DeptName    string       `json:"deptName"`
	Day         string       `json:"day"`     // ISO date of the registration
	Weekday     int          `json:"weekday"` // 0 = Sunday
	Start       string       `json:"start"`
	End         string       `json:"end"`
	PresentFrom string       `json:"presentFrom"` // "" when the person was not recorded
	PresentTo   string       `json:"presentTo"`
	Minutes     int          `json:"minutes"`
	Types       []string     `json:"types"`
	DayExcess   int          `json:"dayExcess"`
	MonthExcess int          `json:"monthExcess"`
	YearExcess  int          `json:"yearExcess"`
	Taxable     int          `json:"taxable"`
	Money       int64        `json:"money"`
	TaxMoney    int64        `json:"taxMoney"`
	Status      string       `json:"status"` // "" when paid
	Note        string       `json:"note"`
	Late        bool         `json:"late"`
	Extra       int          `json:"extra"` // minutes present after the approved end that were not paid
	Segments    []SegmentRow `json:"segments"`
	// RowID is the row of the OT file the registration comes from, which an approval is recorded against.
	RowID int64 `json:"rowId"`
	// NoClock marks overtime worked without clocking. Unclocked is the part with no attendance: it is paid only
	// once approved (UnclockedPaid) and is in Minutes and Money only then. The Unclocked figures are what it adds
	// either way. UnclockedStale says it was approved before but the part is different now.
	NoClock           bool            `json:"noClock"`
	Unclocked         []UnclockedPart `json:"unclocked"`
	UnclockedAll      bool            `json:"unclockedAll"` // no part of the registration has attendance
	UnclockedPaid     bool            `json:"unclockedPaid"`
	UnclockedStale    bool            `json:"unclockedStale"`
	UnclockedMinutes  int             `json:"unclockedMinutes"`
	UnclockedMoney    int64           `json:"unclockedMoney"`
	UnclockedTaxMoney int64           `json:"unclockedTaxMoney"`
}

// UnclockedPart is a stretch of a registration with no attendance.
type UnclockedPart struct {
	Start   string `json:"start"`
	End     string `json:"end"`
	Minutes int    `json:"minutes"`
}

// SegmentRow is the overtime of one registration on one calendar day in one band of the day.
type SegmentRow struct {
	Day         string  `json:"day"`
	Band        int     `json:"band"` // 0 = 0h-6h, 1 = 6h-22h, 2 = 22h-24h
	Type        string  `json:"type"`
	Coef        float64 `json:"coef"`
	Minutes     int     `json:"minutes"`
	DayExcess   int     `json:"dayExcess"`
	MonthExcess int     `json:"monthExcess"`
	YearExcess  int     `json:"yearExcess"`
	Taxable     int     `json:"taxable"`
	Money       int64   `json:"money"`
	TaxMoney    int64   `json:"taxMoney"`
}

// UnregisteredRow is a day a person was present outside normal hours without an overtime registration covering it.
type UnregisteredRow struct {
	Code    string `json:"code"`
	Name    string `json:"name"`
	Day     string `json:"day"`
	From    string `json:"from"`
	To      string `json:"to"`
	Minutes int    `json:"minutes"`
}

// Only keeps the people and registrations of the given employees (0 stands for the registrations that match nobody),
// for an export of what the person filtered. The totals are not recalculated: an export does not carry them.
func (r Report) Only(ids map[int64]bool) Report {
	out := r
	out.Summary, out.Details = nil, nil
	for _, s := range r.Summary {
		if ids[s.EmployeeID] {
			out.Summary = append(out.Summary, s)
		}
	}
	for _, d := range r.Details {
		if ids[d.EmployeeID] {
			out.Details = append(out.Details, d)
		}
	}
	return out
}
