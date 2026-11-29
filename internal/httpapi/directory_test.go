package httpapi

import (
	"net/http"
	"testing"

	"github.com/jooservices/ot-manager/internal/directory"
	"github.com/jooservices/ot-manager/internal/store"
	"github.com/jooservices/ot-manager/internal/testkit"
)

func TestDepartmentsAreManagedOverHTTP(t *testing.T) {
	e := newEnv(t)
	created := e.call("POST", "/api/departments", directory.DepartmentInput{Name: "Bảo trì", Key: "BTR", SunOff: true})
	testkit.Eq(t, "create", created.Code, http.StatusOK)
	d := decode[store.Department](t, created)
	testkit.Eq(t, "created", d.Key+" "+d.Name, "BTR Bảo trì")
	updated := e.call("PUT", "/api/departments/1", directory.DepartmentInput{Name: "Bảo trì mới", SatOff: true})
	testkit.Eq(t, "update", decode[store.Department](t, updated).Name, "Bảo trì mới")
	testkit.Eq(t, "delete", e.status("DELETE", "/api/departments/1", nil), http.StatusNoContent)
}

func TestSuggestKey(t *testing.T) {
	e := newEnv(t)
	w := e.call("GET", "/api/departments/suggest-key?name=Phòng+ABC", nil)
	testkit.Eq(t, "key", decode[map[string]string](t, w)["key"], "ABC")
}

func TestDepartmentErrorsAreMapped(t *testing.T) {
	e := newEnv(t)
	e.call("POST", "/api/departments", directory.DepartmentInput{Name: "Bảo trì", Key: "BTR"})
	bad := e.call("POST", "/api/departments", directory.DepartmentInput{Name: "", Key: "XYZ"})
	testkit.Eq(t, "validation", bad.Code, http.StatusBadRequest)
	contains(t, e.errorMessage(bad), "tên")
	testkit.Eq(t, "bad body", e.status("POST", "/api/departments", "not json"), http.StatusBadRequest)
	testkit.Eq(t, "bad body on update", e.status("PUT", "/api/departments/1", "not json"), http.StatusBadRequest)
	testkit.Eq(t, "bad id on update", e.status("PUT", "/api/departments/abc", directory.DepartmentInput{Name: "x"}), http.StatusNotFound)
	testkit.Eq(t, "bad id on delete", e.status("DELETE", "/api/departments/abc", nil), http.StatusNotFound)
	testkit.Eq(t, "missing", e.status("PUT", "/api/departments/99", directory.DepartmentInput{Name: "x"}), http.StatusNotFound)
}

func TestEmployeesAreManagedOverHTTP(t *testing.T) {
	e := newEnv(t)
	e.call("POST", "/api/departments", directory.DepartmentInput{Name: "Bảo trì", Key: "BTR"})
	created := e.call("POST", "/api/employees", directory.EmployeeInput{Name: "An", DeptID: 1, Salary: 10_000_000})
	emp := decode[store.Employee](t, created)
	testkit.Eq(t, "code", emp.Code, "BTR001")
	updated := e.call("PUT", "/api/employees/1", directory.EmployeeInput{Name: "An B", DeptID: 1, Salary: 12_000_000})
	testkit.Eq(t, "update", decode[store.Employee](t, updated).Name, "An B")
	testkit.Eq(t, "delete", e.status("DELETE", "/api/employees/1", nil), http.StatusNoContent)
}

func TestEmployeeErrorsAreMapped(t *testing.T) {
	e := newEnv(t)
	testkit.Eq(t, "validation", e.status("POST", "/api/employees", directory.EmployeeInput{Name: ""}), http.StatusBadRequest)
	testkit.Eq(t, "bad body", e.status("POST", "/api/employees", "x"), http.StatusBadRequest)
	testkit.Eq(t, "bad body on update", e.status("PUT", "/api/employees/1", "x"), http.StatusBadRequest)
	testkit.Eq(t, "bad id on update", e.status("PUT", "/api/employees/x", directory.EmployeeInput{Name: "a"}), http.StatusNotFound)
	testkit.Eq(t, "bad id on delete", e.status("DELETE", "/api/employees/x", nil), http.StatusNotFound)
	testkit.Eq(t, "missing on delete", e.status("DELETE", "/api/employees/99", nil), http.StatusNotFound)
}

func TestHolidaysAreManagedOverHTTP(t *testing.T) {
	e := newEnv(t)
	one := e.call("POST", "/api/holidays", holidayInput{Day: "2026-12-25", Name: "Giáng sinh"})
	testkit.Eq(t, "save", decode[store.Holiday](t, one).Day, "2026-12-25")
	rng := e.call("POST", "/api/holidays/range", holidayInput{From: "2027-02-01", To: "2027-02-03", Name: "Tết 2027"})
	testkit.Eq(t, "range", decode[map[string]int](t, rng)["count"], 3)
	testkit.Eq(t, "delete", e.status("DELETE", "/api/holidays/2026-12-25", nil), http.StatusNoContent)
	testkit.Eq(t, "delete again", e.status("DELETE", "/api/holidays/2026-12-25", nil), http.StatusNotFound)
}

func TestHolidayErrorsAreMapped(t *testing.T) {
	e := newEnv(t)
	testkit.Eq(t, "bad date", e.status("POST", "/api/holidays", holidayInput{Day: "x", Name: "n"}), http.StatusBadRequest)
	testkit.Eq(t, "bad body", e.status("POST", "/api/holidays", "x"), http.StatusBadRequest)
	testkit.Eq(t, "bad range", e.status("POST", "/api/holidays/range", holidayInput{From: "x", To: "y", Name: "n"}), http.StatusBadRequest)
	testkit.Eq(t, "bad range body", e.status("POST", "/api/holidays/range", "x"), http.StatusBadRequest)
}

func TestRulesCanBeSavedAndAreValidated(t *testing.T) {
	e := newEnv(t)
	boot := decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil))
	changed := boot.Rules
	changed.MonthCapHours = 30
	testkit.Eq(t, "save", e.status("PUT", "/api/rules", changed), http.StatusOK)
	testkit.Eq(t, "kept", decode[bootstrap](t, e.call("GET", "/api/bootstrap", nil)).Rules.MonthCapHours, 30.0)
	changed.StandardHours = 0
	bad := e.call("PUT", "/api/rules", changed)
	testkit.Eq(t, "invalid", bad.Code, http.StatusBadRequest)
	contains(t, e.errorMessage(bad), "Quy tắc OT không hợp lệ")
	testkit.Eq(t, "bad body", e.status("PUT", "/api/rules", "x"), http.StatusBadRequest)
}

func TestPeopleWithoutFormerCodesHaveAnEmptyListNotNull(t *testing.T) {
	e := newEnv(t)
	created := e.call("POST", "/api/employees", directory.EmployeeInput{Name: "An", Salary: 1})
	contains(t, created.Body.String(), `"oldCodes":[]`)
	boot := e.call("GET", "/api/bootstrap", nil)
	contains(t, boot.Body.String(), `"oldCodes":[]`)
}
