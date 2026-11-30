package calculation

import (
	"fmt"
	"math"
	"time"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/fileimport"
	"github.com/jooservices/ot-manager/internal/overtime"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/textfold"
)

const (
	excelEpoch    = 25569 // Excel serial of 1970-01-01
	minutesPerDay = 1440
)

// person is an employee together with what the calculation needs to know about them.
type person struct {
	emp    store.Employee
	dept   store.Department
	worker overtime.Worker
}

// registration is one row of the OT list in the form the calculation uses.
type registration struct {
	index    int
	name     string
	person   *person // nil when the name matches nobody
	day      int64   // days since 1970-01-01
	window   overtime.Window
	rowID    int64 // the row of the OT file
	approved bool
	noClock  bool // overtime that is not clocked: the registered hours are paid
	late     bool
}

// record is one row of the attendance report: a day someone was present.
type record struct {
	person *person
	day    int64
	window overtime.Window
}

type presenceKey struct {
	worker int
	day    int64
}

// prepared is the engine input plus the facts the findings need.
type prepared struct {
	input    overtime.Input
	people   []*person
	regs     []registration
	records  []record
	presence map[presenceKey]overtime.Window
	byWorker map[int][]int // registration indexes of each worker
	stale    map[int]bool  // registrations whose approval no longer matches the part without attendance
	calendar overtime.Calendar
	data     dataset // what was read, kept for the months and the findings
	firstDay float64 // earliest date serial of the loaded data, 0 when there is none
}

func toMinute(serial, fraction float64) overtime.Minute {
	if fraction > 1 { // a full date and time: only the time of day counts
		fraction -= math.Floor(fraction)
	}
	return overtime.Minute((int64(math.Floor(serial))-excelEpoch)*minutesPerDay + int64(math.Round(fraction*minutesPerDay)))
}

// cellAt returns cell k, or nil when the stored row is shorter than expected.
func cellAt(cells []any, k int) any {
	if k >= len(cells) {
		return nil
	}
	return cells[k]
}

func at(cells []any, k int) float64 {
	f, _ := cellAt(cells, k).(float64)
	return f
}

func isNumber(cells []any, k int) bool {
	_, ok := cellAt(cells, k).(float64)
	return ok
}

func textAt(cells []any, k int) string {
	s, _ := cellAt(cells, k).(string)
	return s
}

// people builds the persons and the lookups by folded name and by code (including former codes).
func buildPeople(d dataset) (list []*person, byName, byCode map[string]*person) {
	depts := make(map[int64]store.Department, len(d.depts))
	for _, dp := range d.depts {
		depts[dp.ID] = dp
	}
	byName, byCode = map[string]*person{}, map[string]*person{}
	for _, e := range d.emps {
		dp := depts[e.DeptID]
		p := &person{emp: e, dept: dp, worker: overtime.Worker{
			ID: int(e.ID), SatOff: dp.SatOff, SunOff: dp.SunOff, OrdinaryCap: int(dp.OrdinaryCap), Rate: directory.HourlyRate(e, d.rules.StandardHours),
		}}
		list = append(list, p)
		index(byName, textfold.Fold(e.Name), p)
		index(byCode, e.Code, p)
		for _, old := range e.OldCodes {
			index(byCode, old, p)
		}
	}
	return list, byName, byCode
}

// index adds p under key unless the key is empty or already taken.
func index(m map[string]*person, key string, p *person) {
	if _, taken := m[key]; key != "" && !taken {
		m[key] = p
	}
}

func calendarOf(holidays []store.Holiday) (overtime.Calendar, error) {
	days := make([]time.Time, 0, len(holidays))
	for _, h := range holidays {
		t, err := time.Parse("2006-01-02", h.Day)
		if err != nil {
			return overtime.Calendar{}, fmt.Errorf("holiday %q: %w", h.Day, err)
		}
		days = append(days, t)
	}
	return overtime.NewCalendar(days), nil
}

// registrationOf reads one row of the OT list; ok is false when the row has no usable date or times.
func registrationOf(n int, cells []any, byName map[string]*person) (registration, bool) {
	if !isNumber(cells, fileimport.OTDate) || !isNumber(cells, fileimport.OTStart) || !isNumber(cells, fileimport.OTEnd) {
		return registration{}, false
	}
	serial := at(cells, fileimport.OTDate)
	start := toMinute(serial, at(cells, fileimport.OTStart))
	end := toMinute(serial, at(cells, fileimport.OTEnd))
	if end <= start {
		end += minutesPerDay
	}
	name, status := textAt(cells, fileimport.OTName), textAt(cells, fileimport.OTStatus)
	return registration{
		index: n, name: name, person: byName[textfold.Fold(name)], day: start.Day(), window: overtime.Window{Start: start, End: end},
		approved: status == fileimport.Approved, noClock: fileimport.Ticked(cellAt(cells, fileimport.OTNoClock)),
		late: isNumber(cells, fileimport.OTCreated) && math.Floor(at(cells, fileimport.OTCreated)) > math.Floor(serial),
	}, true
}

// recordOf reads one row of the attendance report; ok is false when the person is unknown, the date is not a date
// or neither time was recorded.
func recordOf(cells []any, byCode map[string]*person) (record, bool) {
	p := byCode[textAt(cells, fileimport.AttCode)]
	if p == nil || !isNumber(cells, fileimport.AttDate) {
		return record{}, false
	}
	in, out := at(cells, fileimport.AttIn), at(cells, fileimport.AttOut)
	if in == 0 && out == 0 {
		return record{}, false
	}
	serial := at(cells, fileimport.AttDate)
	start, end := toMinute(serial, in), toMinute(serial, out)
	if end <= start {
		end += minutesPerDay
	}
	return record{person: p, day: start.Day(), window: overtime.Window{Start: start, End: end}}, true
}

// prepare turns the dataset into the engine input and the lookups the findings use.
func prepare(d dataset) (*prepared, error) {
	cal, err := calendarOf(d.holidays)
	if err != nil {
		return nil, err
	}
	list, byName, byCode := buildPeople(d)
	p := &prepared{people: list, calendar: cal, stale: map[int]bool{}, presence: map[presenceKey]overtime.Window{}, byWorker: map[int][]int{}}
	p.input.Rules, p.input.Calendar = d.rules.Engine(), cal
	for _, pe := range list {
		p.input.Workers = append(p.input.Workers, pe.worker)
	}
	p.readRegistrations(d.ot, byName)
	p.readRecords(d.att, byCode)
	return p, nil
}

func (p *prepared) readRegistrations(rows []dataRow, byName map[string]*person) {
	for _, row := range rows {
		r, ok := registrationOf(len(p.regs), row.Cells, byName)
		if !ok {
			continue
		}
		worker := 0
		if r.person != nil {
			worker = r.person.worker.ID
			p.byWorker[worker] = append(p.byWorker[worker], r.index)
		}
		r.rowID = row.ID
		p.regs = append(p.regs, r)
		p.input.Registrations = append(p.input.Registrations, overtime.Registration{
			ID: r.index, WorkerID: worker, Start: r.window.Start, End: r.window.End, Approved: r.approved, NoClock: r.noClock,
		})
		p.noteDay(r.day)
	}
}

func (p *prepared) readRecords(rows []dataRow, byCode map[string]*person) {
	for _, row := range rows {
		rec, ok := recordOf(row.Cells, byCode)
		if !ok {
			continue
		}
		p.records = append(p.records, rec)
		p.input.Attendance = append(p.input.Attendance, overtime.Attendance{WorkerID: rec.person.worker.ID, Start: rec.window.Start, End: rec.window.End})
		key := presenceKey{rec.person.worker.ID, rec.day}
		p.presence[key] = hull(p.presence[key], rec.window)
		p.noteDay(rec.day)
	}
}

// hull is the smallest window holding both; the zero window counts as nothing.
func hull(a, b overtime.Window) overtime.Window {
	if a == (overtime.Window{}) {
		return b
	}
	return overtime.Window{Start: min(a.Start, b.Start), End: max(a.End, b.End)}
}

// noteDay keeps the earliest date of the loaded data.
func (p *prepared) noteDay(day int64) {
	serial := float64(day + excelEpoch)
	if p.firstDay == 0 || serial < p.firstDay {
		p.firstDay = serial
	}
}
