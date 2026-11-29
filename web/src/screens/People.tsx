import { useMemo, useState } from "react";
import { Button, IconButton, MenuItem, Select, TextField, Tooltip, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import { DataTable } from "../components/DataTable";
import { Confirm, FormDialog } from "../components/Dialogs";
import { Page } from "../components/Page";
import { api } from "../lib/api";
import { moneyText } from "../lib/format";
import { type Column, type Filter, actionsColumn } from "../lib/tableLogic";
import { useApp } from "../state/AppState";
import type { DepartmentView, Employee } from "../types";

const asNumber = (text: string): number => (text.trim() === "" ? 0 : Number(text.replace(/[.,\s]/g, "")));

function EmployeeForm({ employee, departments, onClose }: { employee: Employee | null; departments: DepartmentView[]; onClose: () => void }) {
  const app = useApp();
  const [name, setName] = useState(employee?.name ?? "");
  const [deptId, setDeptId] = useState(employee?.deptId ?? 0);
  const [salary, setSalary] = useState(employee ? String(employee.salary) : "");
  const [hourly, setHourly] = useState(employee?.hourly ? String(employee.hourly) : "");
  const moving = employee !== null && employee.deptId !== 0 && deptId !== employee.deptId;
  const submit = async () => {
    const input = { name, deptId, salary: asNumber(salary), hourly: asNumber(hourly) };
    const error = await app.run("Đang lưu…", async () => {
      if (employee) await api.updateEmployee(employee.id, input);
      else await api.createEmployee(input);
      await app.reload();
    });
    if (!error) app.say(employee ? "Đã lưu nhân sự." : "Đã thêm nhân sự.");
    return error;
  };
  return (
    <FormDialog title={employee ? "Sửa nhân sự" : "Thêm nhân sự"} submit="Lưu" onSubmit={submit} onClose={onClose}>
      <TextField label="Họ và Tên" value={name} onChange={(e) => setName(e.target.value)} autoFocus fullWidth />
      <Select value={deptId} onChange={(e) => setDeptId(Number(e.target.value))} displayEmpty inputProps={{ "aria-label": "Phòng" }} fullWidth>
        <MenuItem value={0}>Chưa có phòng</MenuItem>
        {departments.map((d) => (<MenuItem key={d.id} value={d.id}>{d.name}</MenuItem>))}
      </Select>
      {moving && <Typography variant="body2" color="warning.main">Chuyển phòng có hiệu lực ngay: nhân sự nhận mã mới của phòng mới, mã cũ ({employee?.code}) vẫn được nhận diện trong file chấm công.</Typography>}
      <TextField label="Lương tháng (đ)" value={salary} onChange={(e) => setSalary(e.target.value)} slotProps={{ htmlInput: { inputMode: "numeric" } }} fullWidth />
      <TextField label="Lương giờ (đ), để trống để tính từ lương tháng" value={hourly} onChange={(e) => setHourly(e.target.value)} slotProps={{ htmlInput: { inputMode: "numeric" } }} fullWidth />
    </FormDialog>
  );
}

/** "Nhân sự": the people the OT files are matched to. */
export function People({ initial }: { initial: Record<string, string> }) {
  const app = useApp();
  const [editing, setEditing] = useState<Employee | "new" | null>(null);
  const [deleting, setDeleting] = useState<Employee | null>(null);
  const departments = app.boot?.departments ?? [];
  const nameOf = (id: number) => departments.find((d) => d.id === id)?.name ?? "";
  const rows = app.boot?.employees ?? [];

  const columns = useMemo<Column<Employee>[]>(() => [
    { id: "#", label: "#", value: (e) => e.id },
    { id: "code", label: "Mã NV", value: (e) => e.code || "~", render: (e) => e.code || "—" },
    { id: "name", label: "Họ và Tên", value: (e) => e.name },
    { id: "dept", label: "Phòng", value: (e) => nameOf(e.deptId), render: (e) => nameOf(e.deptId) || "—" },
    { id: "salary", label: "Lương tháng (đ)", align: "right", value: (e) => e.salary, render: (e) => moneyText(e.salary) },
    { id: "hourly", label: "Lương giờ (đ)", align: "right", value: (e) => e.hourly, render: (e) => (e.hourly ? moneyText(e.hourly) : "tính từ lương tháng") },
    { id: "old", label: "Mã cũ", value: (e) => e.oldCodes.join(", "), hidden: true },
    actionsColumn<Employee>((e) => (<>
        <Tooltip title="Sửa"><IconButton size="small" aria-label={`Sửa ${e.name}`} onClick={() => setEditing(e)}><EditIcon fontSize="small" /></IconButton></Tooltip>
        <Tooltip title="Xóa"><IconButton size="small" color="error" aria-label={`Xóa ${e.name}`} onClick={() => setDeleting(e)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
      </>)),
  ], [departments]);
  const filters = useMemo<Filter<Employee>[]>(() => [
    { id: "dept", label: "Phòng", kind: "select", options: () => departments.map((d) => [String(d.id), d.name]), test: (e, v) => String(e.deptId) === v },
    { id: "salary", label: "Lương", kind: "select", options: () => [["none", "Chưa có lương"], ["has", "Đã có lương"]], test: (e, v) => (v === "none") === (e.salary === 0 && e.hourly === 0) },
  ], [departments]);

  const remove = async (e: Employee) => {
    setDeleting(null);
    const error = await app.run("Đang xóa…", async () => { await api.deleteEmployee(e.id); await app.reload(); });
    app.say(error || "Đã xóa nhân sự.");
  };
  return (
    <Page title="Nhân sự" sub="Danh sách nhân sự dùng để khớp tên trong file đăng ký OT và mã trong file chấm công." actions={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing("new")}>Thêm nhân sự</Button>}>
      <DataTable key={JSON.stringify(initial)} label="Nhân sự" rows={rows} columns={columns} filters={filters} initialFilters={{ dept: initial.dept, salary: initial.salary }} rowKey={(e) => String(e.id)} pin={3} pinWidths={[56, 96]} searchText={(e) => `${e.code} ${e.name} ${nameOf(e.deptId)} ${e.oldCodes.join(" ")}`} empty="Chưa có nhân sự." />
      {editing && <EmployeeForm employee={editing === "new" ? null : editing} departments={departments} onClose={() => setEditing(null)} />}
      {deleting && <Confirm title="Xóa nhân sự" confirm="Xóa" danger onClose={() => setDeleting(null)} onConfirm={() => void remove(deleting)}>Xóa “{deleting.name}”? Các đăng ký OT mang tên này sẽ không còn khớp nhân sự.</Confirm>}
    </Page>
  );
}
