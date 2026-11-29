import { useMemo, useRef, useState } from "react";
import { Confirm, Dialog } from "../components/Dialog";
import { ChangeNotice } from "../components/ChangeNotice";
import { DateField } from "../components/DateField";
import { RowActions } from "../components/RowActions";
import { Head, Table } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { readSheet } from "../lib/excel";
import { holidaysOfSheet } from "../lib/holidays";
import { sourceUrl } from "../lib/sources";
import { downloadHolidayTemplate } from "../lib/templates";
import { isoToVn, weekdayNames } from "../lib/format";
import type { Col, Filter } from "../lib/tableLogic";
import { useApp, useData } from "../state/AppState";
import { useDeletion } from "../state/useDeletion";
import type { Holiday } from "../types";

const wdOfIso = (iso: string): number => new Date(`${iso}T00:00:00Z`).getUTCDay();
const p2 = (n: number): string => String(n).padStart(2, "0");

/** The source of a holiday: a link to the text when the source has one, otherwise just its name. */
function SourceChip({ source }: { source: string }) {
  const url = sourceUrl(source);
  if (!url) return <span className="chip neutral">{source || "Thêm tay"}</span>;
  return <a className="chip neutral link" href={url} target="_blank" rel="noopener noreferrer" title="Mở văn bản gốc">{source}</a>;
}

function HolidayDialog({ day, holiday, onClose, onDelete }: { day: string; holiday: Holiday | undefined; onClose: () => void; onDelete: () => void }) {
  const app = useApp();
  const [name, setName] = useState(holiday?.name ?? "");
  const submit = async () => {
    if (name.trim() === "") return "Nhập tên ngày lễ.";
    const error = await app.run("Đang lưu…", async () => { await api.saveHoliday(day, name.trim()); await app.reload(); });
    if (error) return error;
    app.setNotice("ngay-le", `Đã lưu ngày lễ ${isoToVn(day)}.`);
    return "";
  };
  return (
    <Dialog title={`Ngày lễ ${isoToVn(day)} (${weekdayNames[wdOfIso(day)]})`} onClose={onClose} onSubmit={submit} extra={holiday ? { label: "Xóa ngày lễ", onClick: onDelete } : undefined}>
      <label className="fld">Tên ngày lễ<input name="n" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
    </Dialog>
  );
}

function RangeDialog({ year, onClose }: { year: number; onClose: () => void }) {
  const app = useApp();
  const [a, setA] = useState(`${year}-01-01`);
  const [b, setB] = useState(`${year}-01-01`);
  const [name, setName] = useState("");
  const submit = async () => {
    if (!a || !b || !name.trim()) return "Nhập đủ từ ngày, đến ngày và tên.";
    if (a > b) return "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.";
    let count = 0;
    const error = await app.run("Đang lưu…", async () => { count = (await api.saveHolidayRange(a, b, name.trim())).count; await app.reload(); });
    if (error) return error;
    app.setNotice("ngay-le", `Đã thêm ${count} ngày lễ.`);
    return "";
  };
  return (
    <Dialog title="Thêm khoảng ngày lễ" onClose={onClose} onSubmit={submit}>
      <label className="fld">Từ ngày<DateField name="a" label="Từ ngày" value={a} onChange={setA} /></label>
      <label className="fld">Đến ngày<DateField name="b" label="Đến ngày" value={b} onChange={setB} /></label>
      <label className="fld">Tên ngày lễ<input name="n" value={name} onChange={(e) => setName(e.target.value)} /></label>
    </Dialog>
  );
}

function Month({ year, month, holidays, onDay }: { year: number; month: number; holidays: Map<string, Holiday>; onDay: (iso: string) => void }) {
  const lead = (new Date(Date.UTC(year, month, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return (
    <div className="month">
      <h4>Tháng {month + 1}</h4>
      <div className="mg">
        {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((x) => <span className="h" key={x}>{x}</span>)}
        {Array.from({ length: lead }, (_v, i) => <span key={`lead${i}`} />)}
        {Array.from({ length: days }, (_v, i) => {
          const d = i + 1;
          const iso = `${year}-${p2(month + 1)}-${p2(d)}`;
          const h = holidays.get(iso);
          return (
            <button
              key={iso} type="button" title={h?.name} aria-label={`${d}/${month + 1}${h ? `, ${h.name}` : ""}`} onClick={() => onDay(iso)}
              className={`day${h ? " hol" : ""}${(lead + i) % 7 >= 5 ? " wk" : ""}`}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** "Ngày lễ": a calendar of the whole year (click a day to mark or edit it) and the list of the year's holidays. */
export function Holidays() {
  const app = useApp();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [day, setDay] = useState<string | null>(null);
  const [range, setRange] = useState(false);
  const [deleting, setDeleting] = useState<Holiday | null>(null);
  const all = useData().holidays;
  const inYear = useMemo(() => all.filter((h) => h.day.startsWith(`${year}-`)).sort((x, y) => x.day.localeCompare(y.day)), [all, year]);
  const byDay = useMemo(() => new Map(all.map((h) => [h.day, h])), [all]);

  const cols = useMemo<Col<Holiday>[]>(() => [
    { label: "#", cls: "num", cell: (_h, n) => String(n) },
    { label: "Ngày", sort: (h) => h.day, cell: (h) => isoToVn(h.day) },
    { label: "Thứ", sort: (h) => wdOfIso(h.day), cell: (h) => weekdayNames[wdOfIso(h.day)] },
    { label: "Tên ngày lễ", sort: (h) => h.name, cell: (h) => h.name },
    { label: "Nguồn", sort: (h) => h.src, cell: (h) => <SourceChip source={h.src} /> },
    { label: "Thao tác", cell: (h) => <RowActions editLabel="Sửa tên" onEdit={() => setDay(h.day)} onDelete={() => setDeleting(h)} /> },
  ], []);
  const deletion = useDeletion<Holiday>({ noun: "ngày lễ", nameOf: (h) => isoToVn(h.day), remove: (h) => api.deleteHoliday(h.day) });
  const chosen = inYear.filter((h) => deletion.selected.has(h.day));
  const picker = useRef<HTMLInputElement>(null);
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    let message = "";
    const error = await app.run("Đang đọc file…", async () => {
      const { found, skipped } = holidaysOfSheet(await readSheet(await file.arrayBuffer()));
      for (const h of found) await api.saveHoliday(h.day, h.name);
      await app.reload();
      message = `Đã thêm ${found.length} ngày lễ${skipped ? `; bỏ qua ${skipped} dòng không đọc được` : ""}.`;
    });
    app.say(error || message);
  };
  const filters = useMemo<Filter<Holiday>[]>(() => [
    { label: "Tháng", options: () => Array.from({ length: 12 }, (_v, i): [string, string] => [p2(i + 1), `Tháng ${i + 1}`]), test: (h, v) => h.day.slice(5, 7) === v },
  ], []);

  const remove = async (h: Holiday) => {
    setDeleting(null);
    const error = await app.run("Đang xóa…", async () => { await api.deleteHoliday(h.day); await app.reload(); });
    if (!error) app.setNotice("ngay-le", `Đã xóa ngày lễ ${isoToVn(h.day)}.`);
    else app.say(error);
  };

  return (
    <>
      <Head title="Ngày lễ" sub="Ngày lễ dùng chung cho mọi phòng và được ưu tiên hơn ngày nghỉ hằng tuần." />
      <ChangeNotice view="ngay-le" />
      <div className="note">Mặc định 2026: ngày nghỉ lễ hưởng lương theo Điều 112 Bộ luật Lao động 2019 và Ngày Văn hóa Việt Nam (24/11) theo Nghị quyết 28/2026/QH16. Ngày nghỉ hoán đổi làm bù của khối nhà nước không nằm trong danh sách.</div>
      <section className="card">
        <div className="toolbar">
          <button className="ibtn" type="button" title="Năm trước" aria-label="Năm trước" onClick={() => setYear(year - 1)}><Icon name="prev" /></button>
          <b className="yr">{year}</b>
          <button className="ibtn" type="button" title="Năm sau" aria-label="Năm sau" onClick={() => setYear(year + 1)}><Icon name="next" /></button>
          <button className="btn primary" type="button" onClick={() => setRange(true)}><Icon name="add" />Thêm khoảng ngày</button>
          <span className="count">Bấm vào một ngày để đánh dấu hoặc sửa</span>
        </div>
        <div className="cal">
          {Array.from({ length: 12 }, (_v, m) => <Month key={m} year={year} month={m} holidays={byDay} onDay={setDay} />)}
        </div>
      </section>
      <section className="card">
        <Table
          id="ngay-le-list" label="Ngày lễ" cols={cols} rows={inYear} rowKey={(h) => h.day} text={(h) => `${h.day} ${isoToVn(h.day)} ${h.name}`} filters={filters} pin={3} pinW={[56, 120]}
          select={{ selected: deletion.selected, onChange: deletion.setSelected }} onDeleteSelected={() => deletion.ask(chosen)}
          toolbar={
            <>
              <button className="btn" type="button" onClick={() => picker.current?.click()}><Icon name="upload" />Nhập từ file Excel</button>
              <button className="btn" type="button" onClick={downloadHolidayTemplate}><Icon name="dl" />Tải file mẫu</button>
              <input ref={picker} type="file" hidden accept=".xls,.xlsx,.xlsm,.xlsb" aria-label="Chọn file ngày lễ" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
            </>
          }
        />
        <p className="cnote">File Excel gồm hai cột: ngày (dd/mm/yyyy hoặc ô ngày của Excel) và tên ngày lễ; dòng đầu là tiêu đề.</p>
      </section>
      {day && <HolidayDialog key={day} day={day} holiday={byDay.get(day)} onClose={() => setDay(null)} onDelete={() => setDeleting(byDay.get(day) as Holiday)} />}
      {range && <RangeDialog year={year} onClose={() => setRange(false)} />}
      {deletion.pending && (
        <Confirm title="Xóa ngày lễ" onClose={deletion.cancel} onYes={() => void deletion.confirm()}>
          {deletion.pending.length === 1 ? `Xóa ngày lễ “${(deletion.pending[0] as Holiday).name}” (${isoToVn((deletion.pending[0] as Holiday).day)})? Thao tác này không hoàn tác.` : `Xóa ${deletion.pending.length} ngày lễ đã chọn? Thao tác này không hoàn tác.`}
        </Confirm>
      )}
      {deleting && <Confirm title="Xóa ngày lễ" onClose={() => setDeleting(null)} onYes={() => void remove(deleting)}>Xóa ngày lễ “{deleting.name}” ({isoToVn(deleting.day)})? Thao tác này không hoàn tác.</Confirm>}
    </>
  );
}
