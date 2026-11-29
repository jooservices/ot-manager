import { useMemo, useState } from "react";
import { Button, Checkbox, FormControlLabel, IconButton, TextField, Tooltip, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import EditIcon from "@mui/icons-material/Edit";
import { DataTable } from "../components/DataTable";
import { Confirm, FormDialog } from "../components/Dialogs";
import { Page } from "../components/Page";
import { api } from "../lib/api";
import type { Column } from "../lib/tableLogic";
import { useApp } from "../state/AppState";
import type { DepartmentView } from "../types";

function DepartmentForm({ department, onClose }: { department: DepartmentView | null; onClose: () => void }) {
  const app = useApp();
  const [name, setName] = useState(department?.name ?? "");
  const [key, setKey] = useState(department?.key ?? "");
  const [satOff, setSatOff] = useState(department?.satOff ?? false);
  const [sunOff, setSunOff] = useState(department?.sunOff ?? true);
  const suggest = async () => {
    if (!department && name.trim() && !key) setKey(await api.suggestKey(name).catch(() => ""));
  };
  const submit = async () => {
    const input = { name, key, satOff, sunOff };
    const error = await app.run("Đang lưu…", async () => {
      if (department) await api.updateDepartment(department.id, input);
      else await api.createDepartment(input);
      await app.reload();
    });
    if (!error) app.say(department ? "Đã lưu phòng ban." : "Đã thêm phòng ban.");
    return error;
  };
  return (
    <FormDialog title={department ? "Sửa phòng ban" : "Thêm phòng ban"} submit="Lưu" onSubmit={submit} onClose={onClose}>
      <TextField label="Tên phòng ban" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => void suggest()} autoFocus fullWidth />
      <TextField label="Mã phòng (3–4 chữ cái, mở đầu mã nhân sự)" value={key} onChange={(e) => setKey(e.target.value.toUpperCase())} disabled={department !== null} fullWidth />
      <div>
        <Typography variant="body2" color="text.secondary">Ngày nghỉ hằng tuần của phòng (làm vào ngày nghỉ được tính hệ số ngày nghỉ):</Typography>
        <FormControlLabel control={<Checkbox checked={satOff} onChange={(e) => setSatOff(e.target.checked)} />} label="Nghỉ thứ bảy" />
        <FormControlLabel control={<Checkbox checked={sunOff} onChange={(e) => setSunOff(e.target.checked)} />} label="Nghỉ chủ nhật" />
      </div>
    </FormDialog>
  );
}

/** "Phòng ban": each department has its own code prefix and weekly rest days. */
export function Departments() {
  const app = useApp();
  const [editing, setEditing] = useState<DepartmentView | "new" | null>(null);
  const [deleting, setDeleting] = useState<DepartmentView | null>(null);
  const columns = useMemo<Column<DepartmentView>[]>(() => [
    { id: "#", label: "#", value: (d) => d.id },
    { id: "key", label: "Mã phòng", value: (d) => d.key },
    { id: "name", label: "Tên phòng ban", value: (d) => d.name },
    { id: "people", label: "Số người", align: "right", value: (d) => d.people },
    { id: "sat", label: "Nghỉ thứ bảy", value: (d) => (d.satOff ? "Có" : "Không") },
    { id: "sun", label: "Nghỉ chủ nhật", value: (d) => (d.sunOff ? "Có" : "Không") },
    {
      id: "actions", label: "Thao tác", value: () => "",
      render: (d) => (<>
        <Tooltip title="Sửa"><IconButton size="small" aria-label={`Sửa ${d.name}`} onClick={() => setEditing(d)}><EditIcon fontSize="small" /></IconButton></Tooltip>
        <Tooltip title="Xóa"><IconButton size="small" color="error" aria-label={`Xóa ${d.name}`} onClick={() => setDeleting(d)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
      </>),
    },
  ], []);
  const remove = async (d: DepartmentView) => {
    setDeleting(null);
    const error = await app.run("Đang xóa…", async () => { await api.deleteDepartment(d.id); await app.reload(); });
    app.say(error || "Đã xóa phòng ban.");
  };
  return (
    <Page title="Phòng ban" sub="Mỗi phòng ban có mã riêng và ngày nghỉ hằng tuần riêng." actions={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing("new")}>Thêm phòng ban</Button>}>
      <DataTable label="Phòng ban" rows={app.boot?.departments ?? []} columns={columns} rowKey={(d) => String(d.id)} searchText={(d) => `${d.key} ${d.name}`} empty="Chưa có phòng ban." />
      {editing && <DepartmentForm department={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && <Confirm title="Xóa phòng ban" confirm="Xóa" danger onClose={() => setDeleting(null)} onConfirm={() => void remove(deleting)}>Xóa phòng “{deleting.name}”? Chỉ xóa được phòng không còn nhân sự.</Confirm>}
    </Page>
  );
}
