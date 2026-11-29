import { useState } from "react";
import { Dialog } from "../components/Dialog";
import { api } from "../lib/api";
import { cellFromInput, cellInput } from "../lib/cells";
import { attendanceVisible, columnTypes } from "../lib/columns";
import type { CellType } from "../lib/format";
import { useApp } from "../state/AppState";
import type { Cell, FileKind, Row } from "../types";

const HINT: Partial<Record<CellType, string>> = { date: "dd/mm/yyyy", time: "hh:mm", datetime: "dd/mm/yyyy hh:mm" };

/** The columns of a row a person can edit: all of the OT list but its running number, the usual ones of attendance. */
export const editable = (kind: FileKind, header: string[]): number[] =>
  header.map((_h, i) => i).filter((i) => (kind === "ot" ? i > 0 : attendanceVisible.includes(header[i] as string)));

/** Edits one stored row; the server checks it like a row of a file. */
export function RowEdit({ kind, header, id, row, onClose }: { kind: FileKind; header: string[]; id: number; row: Row; onClose: () => void }) {
  const app = useApp();
  const types = columnTypes(kind);
  const columns = editable(kind, header);
  const [text, setText] = useState(() => Object.fromEntries(columns.map((i) => [i, cellInput(types[i] as CellType, row[i])])));
  const submit = async () => {
    const cells: Cell[] = header.map((_h, i) => (columns.includes(i) ? cellFromInput(types[i] as CellType, text[i] as string) : (row[i] ?? "")));
    const error = await app.run("Đang lưu…", async () => { await api.editRow(kind, id, cells); await app.reload(); });
    if (error) return error;
    app.say("Đã lưu dòng.");
    return "";
  };
  return (
    <Dialog title="Sửa dòng" wide onClose={onClose} onSubmit={submit}>
      <div className="editgrid">
        {columns.map((i) => (
          <label className="fld" key={i}>
            {header[i]}
            <input value={text[i]} placeholder={HINT[types[i] as CellType]} onChange={(e) => setText({ ...text, [i]: e.target.value })} />
          </label>
        ))}
      </div>
    </Dialog>
  );
}
