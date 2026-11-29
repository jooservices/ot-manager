import { useState } from "react";
import { DateField } from "../components/DateField";
import { DateTimeField } from "../components/DateTimeField";
import { TimeField } from "../components/TimeField";
import { Dialog } from "../components/Dialog";
import { api } from "../lib/api";
import { cellFromInput, cellInput } from "../lib/cells";
import { attendanceVisible, columnTypes } from "../lib/columns";
import { type CellType, isoToVn, vnToIso } from "../lib/format";
import { validNumber, validTime } from "../lib/timeText";
import { useApp, useData } from "../state/AppState";
import type { Cell, FileKind, Row } from "../types";

/** Whether what is typed in a box is a value its column accepts; an empty box is left to the server to judge. */
export function boxIsValid(type: CellType, text: string): boolean {
  if (text.trim() === "") return true;
  if (type === "time") return validTime(text);
  if (type === "datetime") {
    const [day = "", time = ""] = text.split(" ");
    return vnToIso(day) !== "" && validTime(time);
  }
  return type === "num" ? validNumber(text) : true;
}
const STATUSES = ["Đã duyệt", "Chờ duyệt", "Từ chối"];

/** The columns of a row a person can edit: all of the OT list but its running number, the usual ones of attendance. */
export const editable = (kind: FileKind, header: string[]): number[] =>
  header.map((_h, i) => i).filter((i) => (kind === "ot" ? i > 0 : attendanceVisible.includes(header[i] as string)));

/** The choices of a column that has a fixed or known set of values, with the current value kept even when it is not among them. */
function choices(label: string, kind: FileKind, current: string, status: string[], units: string[]): string[] | null {
  const set = kind === "ot" && label === "Trạng thái" ? status : kind === "ot" && label === "Đơn Vị" ? units : null;
  return set && (set.includes(current) || current === "" ? set : [current, ...set]);
}

/** Edits one stored row; the server checks it like a row of a file. */
export function RowEdit({ kind, header, id, row, onClose }: { kind: FileKind; header: string[]; id: number; row: Row; onClose: () => void }) {
  const app = useApp();
  const boot = useData();
  const types = columnTypes(kind);
  const columns = editable(kind, header);
  // A date is kept as an ISO day (what the date box gives), every other column as the text of its box.
  const [text, setText] = useState(() =>
    Object.fromEntries(columns.map((i) => [i, types[i] === "date" ? vnToIso(cellInput("date", row[i])) : cellInput(types[i] as CellType, row[i])])),
  );
  const people = kind === "ot" ? boot.employees.map((e) => e.name) : boot.employees.map((e) => e.code).filter(Boolean);
  const units = boot.departments.map((d) => d.name);
  const wrong = columns.filter((i) => types[i] !== "date" && !boxIsValid(types[i] as CellType, text[i] as string));
  const submit = async () => {
    if (wrong.length) return `Giá trị chưa hợp lệ: ${wrong.map((i) => header[i]).join(", ")}. Giờ nhập dạng hh:mm (00:00 đến 23:59), ngày dd/mm/yyyy, số chỉ gồm chữ số.`;
    const cells: Cell[] = header.map((_h, i) => {
      if (!columns.includes(i)) return row[i] ?? "";
      const t = text[i] as string;
      return cellFromInput(types[i] as CellType, types[i] === "date" && t ? isoToVn(t) : t);
    });
    const error = await app.run("Đang lưu…", async () => { await api.editRow(kind, id, cells); await app.reload(); });
    if (error) return error;
    app.say("Đã lưu dòng.");
    return "";
  };
  const set = (i: number, v: string) => setText({ ...text, [i]: v });
  const field = (i: number) => {
    const label = header[i] as string;
    const options = choices(label, kind, text[i] as string, STATUSES, units);
    if (types[i] === "date") return <DateField label={label} value={text[i] as string} onChange={(v) => set(i, v)} />;
    if (options) return <select aria-label={label} value={text[i]} onChange={(e) => set(i, e.target.value)}>{options.map((o) => <option key={o}>{o}</option>)}</select>;
    if (types[i] === "time") return <TimeField label={label} value={text[i] as string} onChange={(v) => set(i, v)} />;
    if (types[i] === "datetime") return <DateTimeField label={label} value={text[i] as string} onChange={(v) => set(i, v)} />;
    const listed = label === "Họ và Tên" || label === "Mã NV";
    return (
      <>
        <input aria-label={label} value={text[i]} list={listed ? `list-${i}` : undefined} inputMode={types[i] === "num" ? "decimal" : undefined} aria-invalid={wrong.includes(i) || undefined} onChange={(e) => set(i, e.target.value)} />
        {listed && <datalist id={`list-${i}`}>{people.map((p) => <option key={p} value={p} />)}</datalist>}
      </>
    );
  };
  return (
    <Dialog title="Sửa dòng" wide onClose={onClose} onSubmit={submit}>
      <div className="editgrid">
        {columns.map((i) => <div className={`fld${types[i] === "datetime" ? " span2" : ""}`} key={i}><span>{header[i]}</span>{field(i)}</div>)}
      </div>
    </Dialog>
  );
}
