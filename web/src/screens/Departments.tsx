import { useEffect, useMemo, useState } from "react";
import { Confirm, Dialog } from "../components/Dialog";
import { ChangeNotice } from "../components/ChangeNotice";
import { RowActions } from "../components/RowActions";
import { Head, Table } from "../components/Table";
import { Icon } from "../icons";
import { DecimalInput } from "../components/DecimalInput";
import { api } from "../lib/api";
import { go } from "../lib/route";
import type { Col, Filter } from "../lib/tableLogic";
import { useApp, useData } from "../state/AppState";
import { useDeletion } from "../state/useDeletion";
import type { DepartmentView } from "../types";

const restChips = (d: DepartmentView) => (
  <span className="chips">
    {d.satOff || d.sunOff ? (<>{d.satOff && <span className="chip info">Thứ Bảy</span>}{d.sunOff && <span className="chip wait">Chủ nhật</span>}</>) : <span className="chip neutral">Không có</span>}
  </span>
);

/** The dialog to add or edit a department; `prefill` starts a new one from a name found in a file. */
export function DepartmentDialog({ department, prefill, onClose }: { department: DepartmentView | null; prefill?: string; onClose: () => void }) {
  const app = useApp();
  const [name, setName] = useState(department?.name ?? prefill ?? "");
  const [key, setKey] = useState(department?.key ?? "");
  useEffect(() => {
    if (prefill) void api.suggestKey(prefill).then(setKey).catch(() => undefined);
  }, [prefill]);
  const [touched, setTouched] = useState(false);
  const [satOff, setSatOff] = useState(department?.satOff ?? false);
  const [sunOff, setSunOff] = useState(department?.sunOff ?? true);
  const [capHours, setCapHours] = useState(department?.ordinaryCap ? department.ordinaryCap / 60 : NaN);

  const typeName = (value: string) => {
    setName(value);
    if (!department && !touched) void api.suggestKey(value).then(setKey).catch(() => undefined);
  };
  const submit = async () => {
    const k = key.trim().toUpperCase();
    if (name.trim() === "") return "Nhập tên phòng.";
    if (!/^[A-Z]{3,4}$/.test(k)) return "Key phải gồm 3 đến 4 chữ cái.";
    if (!Number.isNaN(capHours) && (capHours < 0.25 || capHours > 24)) return "Giới hạn OT ngày thường phải từ 0,25 đến 24 giờ, hoặc để trống để dùng mặc định.";
    const error = await app.run("Đang lưu…", async () => {
      const input = { name, key: k, satOff, sunOff, ordinaryCap: Number.isNaN(capHours) ? 0 : Math.round(capHours * 60) };
      if (department) await api.updateDepartment(department.id, input);
      else await api.createDepartment(input);
      await app.reload();
    });
    if (error) return error;
    if (department) app.setNotice("phong-ban", "Đã lưu phòng. Ngày nghỉ của phòng ảnh hưởng đến loại ngày khi OT.");
    app.say(`Đã lưu ${name.trim()}.`);
    return "";
  };
  return (
    <Dialog title={department ? "Sửa phòng" : "Thêm phòng"} onClose={onClose} onSubmit={submit}>
      <label className="fld">Tên phòng<input name="name" value={name} onChange={(e) => typeName(e.target.value)} autoFocus /></label>
      <label className="fld">
        Key phòng
        <input name="key" value={key} maxLength={4} readOnly={department !== null} onChange={(e) => { setTouched(true); setKey(e.target.value); }} />
        <small>3 đến 4 chữ cái, dùng làm đầu mã NV.</small>
      </label>
      <fieldset className="fld">
        <legend>Ngày nghỉ hằng tuần</legend>
        <label className="chk"><input type="checkbox" checked={satOff} onChange={(e) => setSatOff(e.target.checked)} /> Thứ Bảy</label>
        <label className="chk"><input type="checkbox" checked={sunOff} onChange={(e) => setSunOff(e.target.checked)} /> Chủ nhật</label>
      </fieldset>
      <label className="fld">
        Giới hạn OT ngày thường mỗi ngày (giờ)
        <DecimalInput value={capHours} onChange={setCapHours} label="Giới hạn OT ngày thường (giờ)" />
        <small>Để trống để dùng mặc định chung ở Quy tắc OT (ví dụ phòng Bảo trì: 4).</small>
      </label>
    </Dialog>
  );
}

/** "Phòng ban": each department has its own key (start of the person's code) and weekly rest days. */
export function Departments() {
  const [editing, setEditing] = useState<DepartmentView | "new" | null>(null);
  const rows = useData().departments;

  const cols = useMemo<Col<DepartmentView>[]>(() => [
    { label: "#", cls: "num", cell: (_d, n) => String(n) },
    { label: "Key", sort: (d) => d.key, cell: (d) => <b>{d.key}</b> },
    { label: "Tên phòng", sort: (d) => d.name, cell: (d) => d.name },
    { label: "Ngày nghỉ", sort: (d) => `${d.satOff ? 1 : 0}${d.sunOff ? 1 : 0}`, cell: restChips },
    { label: "Giới hạn OT ngày thường", cls: "num", sort: (d) => d.ordinaryCap, cell: (d) => (d.ordinaryCap ? `${String(d.ordinaryCap / 60).replace(".", ",")} giờ` : "Mặc định") },
    {
      label: "Số nhân sự", cls: "num", sort: (d) => d.people,
      cell: (d) => (d.people ? <button className="link plain" type="button" onClick={() => go("nhan-su", { dept: String(d.id) })}>{d.people}</button> : "0"),
    },
    {
      label: "Thao tác",
      cell: (d) => <RowActions onEdit={() => setEditing(d)} onDelete={() => deletion.ask([d])} blocked={d.people > 0 ? `Còn ${d.people} nhân sự` : undefined} />,
    },
  ], []);
  const filters = useMemo<Filter<DepartmentView>[]>(() => [
    { label: "Ngày nghỉ", options: () => [["sat", "Có thứ Bảy"], ["sun", "Có Chủ nhật"], ["none", "Không có ngày nghỉ"]], test: (d, v) => (v === "sat" ? d.satOff : v === "sun" ? d.sunOff : !d.satOff && !d.sunOff) },
    { label: "Nhân sự", options: () => [["has", "Còn nhân sự"], ["empty", "Chưa có nhân sự"]], test: (d, v) => (v === "has" ? d.people > 0 : d.people === 0) },
  ], []);

  const deletion = useDeletion<DepartmentView>({ noun: "phòng", nameOf: (d) => d.name, remove: (d) => api.deleteDepartment(d.id), deletable: (d) => d.people === 0 });
  const chosen = rows.filter((d) => deletion.selected.has(String(d.id)));

  return (
    <>
      <Head title="Phòng ban" sub="Mỗi phòng có key riêng (đầu mã NV) và ngày nghỉ riêng. Nhân sự dùng ngày nghỉ của phòng mình để tính loại ngày khi OT." />
      <ChangeNotice view="phong-ban" />
      <section className="card">
        <Table
          id="phong-ban" label="Phòng ban" cols={cols} rows={rows} rowKey={(d) => String(d.id)} text={(d) => `${d.key} ${d.name}`} filters={filters} pin={3}
          select={{ selected: deletion.selected, onChange: deletion.setSelected }} onDeleteSelected={() => deletion.ask(chosen)}
          toolbar={(<>
            <button className="btn primary" type="button" onClick={() => setEditing("new")}><Icon name="add" />Thêm phòng</button>
          </>)}
        />
      </section>
      {editing && <DepartmentDialog department={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deletion.pending && (
        <Confirm title="Xóa phòng" onClose={deletion.cancel} onYes={() => void deletion.confirm()}>
          {deletion.pending.length === 1 ? `Xóa “${deletion.pending[0]?.name}” (${deletion.pending[0]?.key})? Thao tác này không hoàn tác.` : `Xóa ${deletion.pending.length} phòng đã chọn? Phòng còn nhân sự sẽ được giữ lại. Thao tác này không hoàn tác.`}
        </Confirm>
      )}
    </>
  );
}
