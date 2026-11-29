import { useMemo, useState } from "react";
import { Button, IconButton, TextField, Tooltip } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import DeleteIcon from "@mui/icons-material/Delete";
import { DataTable } from "../components/DataTable";
import { Confirm, FormDialog } from "../components/Dialogs";
import { Page } from "../components/Page";
import { api } from "../lib/api";
import { isoToVn, weekdayNames } from "../lib/format";
import type { Column } from "../lib/tableLogic";
import { useApp } from "../state/AppState";
import type { Holiday } from "../types";

const weekdayOf = (iso: string): string => weekdayNames[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? "";

function HolidayForm({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [name, setName] = useState("");
  const submit = async () => {
    const error = await app.run("Đang lưu…", async () => {
      if (to && to !== from) await api.saveHolidayRange(from, to, name);
      else await api.saveHoliday(from, name);
      await app.reload();
    });
    if (!error) app.say("Đã thêm ngày lễ.");
    return error;
  };
  return (
    <FormDialog title="Thêm ngày lễ" submit="Lưu" onSubmit={submit} onClose={onClose}>
      <TextField label="Tên ngày lễ" value={name} onChange={(e) => setName(e.target.value)} autoFocus fullWidth />
      <TextField label="Từ ngày" type="date" value={from} onChange={(e) => setFrom(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
      <TextField label="Đến ngày (để trống nếu chỉ một ngày)" type="date" value={to} onChange={(e) => setTo(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} fullWidth />
    </FormDialog>
  );
}

/** "Ngày lễ": days paid at the holiday rate, whatever the weekday. */
export function Holidays() {
  const app = useApp();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Holiday | null>(null);
  const columns = useMemo<Column<Holiday>[]>(() => [
    { id: "#", label: "#", value: (h) => h.day },
    { id: "day", label: "Ngày", value: (h) => h.day, render: (h) => isoToVn(h.day) },
    { id: "weekday", label: "Thứ", value: (h) => weekdayOf(h.day) },
    { id: "name", label: "Tên ngày lễ", value: (h) => h.name },
    { id: "src", label: "Nguồn", value: (h) => h.src },
    { id: "actions", label: "Thao tác", value: () => "", render: (h) => (<Tooltip title="Xóa"><IconButton size="small" color="error" aria-label={`Xóa ${h.name}`} onClick={() => setDeleting(h)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>) },
  ], []);
  const remove = async (h: Holiday) => {
    setDeleting(null);
    const error = await app.run("Đang xóa…", async () => { await api.deleteHoliday(h.day); await app.reload(); });
    app.say(error || "Đã xóa ngày lễ.");
  };
  return (
    <Page title="Ngày lễ" sub="Làm vào các ngày này được tính hệ số ngày lễ. Mặc định là các ngày nghỉ lễ năm 2026 theo Bộ luật Lao động." actions={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setAdding(true)}>Thêm ngày lễ</Button>}>
      <DataTable label="Ngày lễ" rows={app.boot?.holidays ?? []} columns={columns} rowKey={(h) => h.day} searchText={(h) => `${isoToVn(h.day)} ${h.name} ${h.src}`} empty="Chưa có ngày lễ." />
      {adding && <HolidayForm onClose={() => setAdding(false)} />}
      {deleting && <Confirm title="Xóa ngày lễ" confirm="Xóa" danger onClose={() => setDeleting(null)} onConfirm={() => void remove(deleting)}>Xóa ngày lễ “{deleting.name}” ({isoToVn(deleting.day)})?</Confirm>}
    </Page>
  );
}
