import { useMemo, useState } from "react";
import { Confirm, Dialog } from "../components/Dialog";
import { Head, IconButton, Table } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { go } from "../lib/route";
import type { Col, Filter } from "../lib/tableLogic";
import { useApp, useData } from "../state/AppState";
import type { DepartmentView } from "../types";

const restChips = (d: DepartmentView) => (
  <span className="chips">
    {d.satOff || d.sunOff ? (<>{d.satOff && <span className="chip neutral">Thứ Bảy</span>}{d.sunOff && <span className="chip neutral">Chủ nhật</span>}</>) : <span className="chip neutral">Không có</span>}
  </span>
);
const workText = (d: DepartmentView) => (d.satOff && d.sunOff ? "Thứ Hai đến thứ Sáu" : d.sunOff ? "Thứ Hai đến thứ Bảy" : d.satOff ? "Thứ Hai đến thứ Sáu, Chủ nhật" : "Cả tuần");

function DepartmentDialog({ department, onClose }: { department: DepartmentView | null; onClose: () => void }) {
  const app = useApp();
  const [name, setName] = useState(department?.name ?? "");
  const [key, setKey] = useState(department?.key ?? "");
  const [touched, setTouched] = useState(false);
  const [satOff, setSatOff] = useState(department?.satOff ?? false);
  const [sunOff, setSunOff] = useState(department?.sunOff ?? true);

  const typeName = (value: string) => {
    setName(value);
    if (!department && !touched) void api.suggestKey(value).then(setKey).catch(() => undefined);
  };
  const submit = async () => {
    const k = key.trim().toUpperCase();
    if (name.trim() === "") return "Nhập tên phòng.";
    if (!/^[A-Z]{3,4}$/.test(k)) return "Key phải gồm 3 đến 4 chữ cái.";
    const error = await app.run("Đang lưu…", async () => {
      const input = { name, key: k, satOff, sunOff };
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
    </Dialog>
  );
}

/** "Phòng ban": each department has its own key (start of the person's code) and weekly rest days. */
export function Departments() {
  const app = useApp();
  const [editing, setEditing] = useState<DepartmentView | "new" | null>(null);
  const [deleting, setDeleting] = useState<DepartmentView[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const rows = useData().departments;

  const cols = useMemo<Col<DepartmentView>[]>(() => [
    { label: "#", cls: "num", cell: (_d, n) => String(n) },
    { label: "Key", sort: (d) => d.key, cell: (d) => <b>{d.key}</b> },
    { label: "Tên phòng", sort: (d) => d.name, cell: (d) => d.name },
    { label: "Ngày nghỉ", sort: (d) => `${d.satOff ? 1 : 0}${d.sunOff ? 1 : 0}`, cell: restChips },
    { label: "Ngày làm việc", sort: workText, cell: workText },
    {
      label: "Số nhân sự", cls: "num", sort: (d) => d.people,
      cell: (d) => (d.people ? <button className="link plain" type="button" onClick={() => go("nhan-su", { dept: String(d.id) })}>{d.people}</button> : "0"),
    },
    {
      label: "Thao tác",
      cell: (d) => (
        <span className="acts-cell">
          <IconButton label="Sửa" icon="edit" onClick={() => setEditing(d)} />
          <IconButton label="Xóa" icon="del" danger disabled={d.people > 0} onClick={() => setDeleting([d])} />
          {d.people > 0 && <span className="why">Còn {d.people} nhân sự</span>}
        </span>
      ),
    },
  ], []);
  const filters = useMemo<Filter<DepartmentView>[]>(() => [
    { label: "Ngày nghỉ", options: () => [["sat", "Có thứ Bảy"], ["sun", "Có Chủ nhật"], ["none", "Không có ngày nghỉ"]], test: (d, v) => (v === "sat" ? d.satOff : v === "sun" ? d.sunOff : !d.satOff && !d.sunOff) },
    { label: "Nhân sự", options: () => [["has", "Còn nhân sự"], ["empty", "Chưa có nhân sự"]], test: (d, v) => (v === "has" ? d.people > 0 : d.people === 0) },
  ], []);

  const remove = async (list: DepartmentView[]) => {
    setDeleting(null);
    const deletable = list.filter((d) => d.people === 0);
    const error = await app.run("Đang xóa…", async () => {
      for (const d of deletable) await api.deleteDepartment(d.id);
      await app.reload();
    });
    setSelected(new Set());
    const skipped = list.length - deletable.length;
    app.say(error || (skipped ? `Đã xóa ${deletable.length} phòng, ${skipped} phòng còn nhân sự nên giữ lại.` : list.length === 1 ? `Đã xóa ${list[0]?.name}.` : `Đã xóa ${list.length} phòng.`));
  };
  const chosen = rows.filter((d) => selected.has(String(d.id)));
  const note = app.notice?.view === "phong-ban" ? app.notice.text : "";

  return (
    <>
      <Head title="Phòng ban" sub="Mỗi phòng có key riêng (đầu mã NV) và ngày nghỉ riêng. Nhân sự dùng ngày nghỉ của phòng mình để tính loại ngày khi OT." />
      {note && <div className="alert info" role="status">{note} Tính OT sẽ tính lại theo thay đổi này. <a className="link" href="#tinh-ot">Xem Tính OT</a></div>}
      <section className="card">
        <Table
          id="phong-ban" label="Phòng ban" cols={cols} rows={rows} rowKey={(d) => String(d.id)} text={(d) => `${d.key} ${d.name}`} filters={filters} pin={3}
          select={{ selected, onChange: (s) => setSelected(s) }}
          toolbar={(<>
            <button className="btn primary" type="button" onClick={() => setEditing("new")}><Icon name="add" />Thêm phòng</button>
            {chosen.length > 0 && <button className="btn danger" type="button" onClick={() => setDeleting(chosen)}><Icon name="del" />Xóa đã chọn ({chosen.length})</button>}
          </>)}
        />
      </section>
      {editing && <DepartmentDialog department={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
      {deleting && (
        <Confirm title="Xóa phòng" onClose={() => setDeleting(null)} onYes={() => void remove(deleting)}>
          {deleting.length === 1 ? `Xóa “${deleting[0]?.name}” (${deleting[0]?.key})? Thao tác này không hoàn tác.` : `Xóa ${deleting.length} phòng đã chọn? Phòng còn nhân sự sẽ được giữ lại. Thao tác này không hoàn tác.`}
        </Confirm>
      )}
    </>
  );
}
