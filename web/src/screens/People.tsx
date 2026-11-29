import { useMemo, useState } from "react";
import { Confirm, Dialog } from "../components/Dialog";
import { Head, IconButton, Table } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { moneyText } from "../lib/format";
import { type Col, type Filter, showFiltered } from "../lib/tableLogic";
import { go } from "../lib/route";
import { useApp, useData } from "../state/AppState";
import type { DepartmentView, Employee } from "../types";

const nextCode = (d: DepartmentView) => `${d.key}${String(d.seq + 1).padStart(3, "0")}`;
const digits = (text: string): number => parseInt(text.replace(/\D/g, ""), 10) || 0;

/** What the code hint under the department says, as in the design. */
function codeHint(employee: Employee | null, dept: DepartmentView | undefined, departments: DepartmentView[]): string {
  const hadDept = employee !== null && employee.deptId !== 0;
  if (hadDept && employee) {
    const from = (departments.find((d) => d.id === employee.deptId) as DepartmentView).name;
    if (dept && dept.id !== employee.deptId) return `Chuyển từ ${from} sang ${dept.name}, có hiệu lực ngay. Mã NV đổi từ ${employee.code} thành ${nextCode(dept)}.`;
    const old = employee.oldCodes.length ? `. Mã cũ: ${employee.oldCodes.join(", ")}` : "";
    return `Mã NV: ${employee.code}${old}. Chọn phòng khác để chuyển phòng, có hiệu lực ngay.`;
  }
  if (dept) return `${employee ? `Gán vào ${dept.name}: mã NV sẽ là ` : "Mã NV sẽ là "}${nextCode(dept)} (tự sinh theo phòng).`;
  return "Chưa chọn phòng thì chưa có mã NV. Mã được sinh khi gán phòng.";
}

function EmployeeDialog({ employee, prefill, onClose }: { employee: Employee | null; prefill?: string; onClose: () => void }) {
  const app = useApp();
  const { departments, rules } = useData();
  const standard = rules.standardHours;
  const [name, setName] = useState(employee?.name ?? prefill ?? "");
  const [deptId, setDeptId] = useState(employee?.deptId ?? 0);
  const [salary, setSalary] = useState(employee ? String(employee.salary) : "");
  const [hourly, setHourly] = useState(employee?.hourly ? String(employee.hourly) : "");
  const hadDept = employee !== null && employee.deptId !== 0;
  const dept = departments.find((d) => d.id === deptId);
  const warn = !hadDept && !dept;

  const submit = async () => {
    const input = { name, deptId, salary: Number(salary), hourly: Number(hourly) };
    if (name.trim() === "") return "Nhập họ và tên.";
    if (salary === "" || Number(salary) < 0) return "Nhập lương tháng.";
    let saved: Employee | undefined;
    const error = await app.run("Đang lưu…", async () => {
      saved = employee ? await api.updateEmployee(employee.id, input) : await api.createEmployee(input);
      await app.reload();
    });
    if (error) return error;
    const who = name.trim();
    if (!employee) app.say(saved?.code ? `Đã thêm ${who} với mã ${saved.code}.` : `Đã thêm ${who}. Nhân sự này chưa thuộc phòng nào.`);
    else if (saved && saved.code !== employee.code) app.say(employee.code ? `Đã chuyển ${who} sang ${dept?.name}. Mã NV đổi từ ${employee.code} thành ${saved.code}.` : `Đã gán ${who} vào ${dept?.name}. Mã NV: ${saved.code}.`);
    else app.say(`Đã lưu ${who}.`);
    return "";
  };
  return (
    <Dialog title={employee ? "Sửa nhân sự" : "Thêm nhân sự"} onClose={onClose} onSubmit={submit}>
      <label className="fld">Họ và Tên<input name="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <label className="fld">
        Phòng
        <select name="dept" value={deptId} onChange={(e) => setDeptId(Number(e.target.value))}>
          {!hadDept && <option value={0}>— Chưa chọn phòng —</option>}
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.key})</option>)}
        </select>
        <small className={warn ? "warn" : undefined}>{codeHint(employee, dept, departments)}</small>
      </label>
      <label className="fld">Lương tháng (đ)<input name="salary" type="number" min={0} step={100000} value={salary} onChange={(e) => setSalary(e.target.value)} /></label>
      <label className="fld">
        Lương giờ (đ)
        <input name="hourly" type="number" min={0} step={1000} value={hourly} onChange={(e) => setHourly(e.target.value)} />
        <small>Để trống để tự tính = lương tháng ÷ {standard}</small>
      </label>
    </Dialog>
  );
}

/** "Nhân sự": the people the OT files are matched to, with their pay. */
export function People({ initial }: { initial: Record<string, string> }) {
  const app = useApp();
  const { departments, employees: rows, rules } = useData();
  const [editing, setEditing] = useState<Employee | "new" | null>(null);
  const [deleting, setDeleting] = useState<Employee[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const standard = rules.standardHours;
  const deptName = (id: number) => departments.find((d) => d.id === id)?.name ?? "";
  const hourlyOf = (e: Employee) => (e.hourly ? e.hourly : e.salary / standard);
  const orphans = rows.filter((e) => e.deptId === 0).length;

  const change = async (e: Employee, patch: Partial<Employee>) => {
    const next = { name: e.name, deptId: e.deptId, salary: e.salary, hourly: e.hourly, ...patch };
    const error = await app.run("Đang lưu…", async () => { await api.updateEmployee(e.id, next); await app.reload(); });
    app.say(error || (patch.hourly === 0 ? "Lương giờ về tự tính." : `Đã lưu ${e.name}.`));
  };
  const numberInput = (e: Employee, field: "salary" | "hourly", value: number, label: string) => (
    <input
      key={`${e.id}${field}${value}`} className="cellin sm" type="text" inputMode="numeric" defaultValue={moneyText(value)} aria-label={`${label} của ${e.name}`}
      onBlur={(ev) => {
        const n = digits(ev.target.value);
        if (n !== (field === "salary" ? e.salary : hourlyOf(e))) void change(e, { [field]: n });
        else ev.target.value = moneyText(value);
      }}
      onKeyDown={(ev) => ev.key === "Enter" && ev.currentTarget.blur()}
    />
  );

  const cols = useMemo<Col<Employee>[]>(() => [
    { label: "#", cls: "num", cell: (_e, n) => String(n) },
    { label: "Mã NV", sort: (e) => e.code || "~", cell: (e) => (e.code ? e.code : <span className="muted">chưa có</span>) },
    { label: "Họ và Tên", sort: (e) => e.name, cell: (e) => <button className="link plain" type="button" onClick={() => go("tinh-ot-chi-tiet", { emp: String(e.id) })}>{e.name}</button> },
    { label: "Phòng", sort: (e) => deptName(e.deptId) || "~", cell: (e) => (e.deptId === 0 ? <span className="chip bad">Chưa thuộc phòng nào</span> : deptName(e.deptId)) },
    { label: "Lương tháng (đ)", cls: "num", sort: (e) => e.salary, cell: (e) => numberInput(e, "salary", e.salary, "Lương tháng") },
    { label: "Lương giờ (đ)", cls: "num", sort: hourlyOf, cell: (e) => numberInput(e, "hourly", hourlyOf(e), "Lương giờ") },
    {
      label: "Nguồn lương giờ",
      cell: (e) => (e.hourly ? (<><span className="chip wait">Sửa tay</span> <button className="link" type="button" onClick={() => void change(e, { hourly: 0 })}>Về tự tính</button></>) : <span className="chip ok">Tự tính</span>),
    },
    {
      label: "Thao tác",
      cell: (e) => (<span className="acts-cell"><IconButton label="Sửa" icon="edit" onClick={() => setEditing(e)} /><IconButton label="Xóa" icon="del" danger onClick={() => setDeleting([e])} /></span>),
    },
  ], [departments, standard]);
  const filters = useMemo<Filter<Employee>[]>(() => [
    { label: "Phòng", options: () => [["none", "Chưa thuộc phòng nào"], ...departments.map((d): [string, string] => [String(d.id), d.name])], test: (e, v) => (v === "none" ? e.deptId === 0 : String(e.deptId) === v) },
    { label: "Lương", options: () => [["none", "Chưa có lương"], ["has", "Đã có lương"]], test: (e, v) => (e.salary === 0 && e.hourly === 0) === (v === "none") },
  ], [departments]);
  useMemo(() => {
    if (initial.dept || initial.salary) showFiltered("nhan-su", { Phòng: initial.dept, Lương: initial.salary });
  }, [initial.dept, initial.salary]);

  const remove = async (list: Employee[]) => {
    setDeleting(null);
    let failed = 0;
    const error = await app.run("Đang xóa…", async () => {
      for (const e of list) await api.deleteEmployee(e.id).catch(() => { failed++; });
      await app.reload();
    });
    setSelected(new Set());
    app.say(error || (failed ? `Đã xóa ${list.length - failed} nhân sự, ${failed} không xóa được.` : list.length === 1 ? `Đã xóa ${list[0]?.name}.` : `Đã xóa ${list.length} nhân sự.`));
  };
  const chosen = rows.filter((e) => selected.has(String(e.id)));

  return (
    <>
      <Head title="Nhân sự" sub="Nhập nhân sự cùng lương. Mã NV tự sinh theo phòng; đổi phòng trong cửa sổ Sửa, có hiệu lực ngay." />
      {orphans > 0 && <div className="alert" role="alert"><b>{orphans} nhân sự chưa thuộc phòng nào.</b> Mở “Sửa” và chọn phòng để nhân sự có mã NV và có ngày nghỉ.</div>}
      <section className="card">
        <Table
          id="nhan-su" label="Nhân sự" cols={cols} rows={rows} rowKey={(e) => String(e.id)} text={(e) => `${e.code} ${e.name} ${deptName(e.deptId)}`} filters={filters}
          pin={3} rowClass={(e) => (e.deptId === 0 ? "orphan" : "")} select={{ selected, onChange: (s) => setSelected(s) }}
          toolbar={(<>
            <button className="btn primary" type="button" onClick={() => setEditing("new")}><Icon name="add" />Thêm nhân sự</button>
            {chosen.length > 0 && <button className="btn danger" type="button" onClick={() => setDeleting(chosen)}><Icon name="del" />Xóa đã chọn ({chosen.length})</button>}
            <span className="inline">Số giờ chuẩn / tháng: <b>{standard}</b> <a className="link" href="#quy-tac-ot">Sửa trong Quy tắc OT</a></span>
          </>)}
        />
      </section>
      {editing && <EmployeeDialog employee={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm title="Xóa nhân sự" onClose={() => setDeleting(null)} onYes={() => void remove(deleting)}>
          {deleting.length === 1
            ? `Xóa hẳn “${deleting[0]?.name}”${deleting[0]?.code ? ` (${deleting[0].code})` : ""}? Các lần OT mang tên này sẽ không còn khớp với nhân sự. Thao tác này không hoàn tác.`
            : `Xóa hẳn ${deleting.length} nhân sự đã chọn? Các lần OT mang tên họ sẽ không còn khớp với nhân sự. Thao tác này không hoàn tác.`}
        </Confirm>
      )}
    </>
  );
}

export { EmployeeDialog };
