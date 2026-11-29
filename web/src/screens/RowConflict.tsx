import { Notice } from "../components/Dialog";
import { Plain } from "../components/Plain";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { shownCell } from "../lib/columns";
import type { Col } from "../lib/tableLogic";
import { useApp } from "../state/AppState";
import type { FileKind, Row } from "../types";

interface Difference {
  column: string;
  current: string;
  offered: string;
}

/** The columns in which the row a file offered differs from the stored row, as the table would show them. */
export function differences(kind: FileKind, header: string[], current: Row, offered: Row): Difference[] {
  return header.flatMap((column, i) => {
    const [now, then] = [shownCell(kind, i, current), shownCell(kind, i, offered)];
    return now === then ? [] : [{ column, current: now, offered: then }];
  });
}

const cols: Col<Difference>[] = [
  { label: "Cột", cell: (d) => d.column },
  { label: "Đang có", cell: (d) => d.current },
  { label: "Trong file", cell: (d) => d.offered },
];

/** A stored row that a later file wanted to change: what differs, and the choice between keeping it and taking the file's. */
export function RowConflict({ kind, header, id, current, offered, onClose }: { kind: FileKind; header: string[]; id: number; current: Row; offered: Row; onClose: () => void }) {
  const app = useApp();
  const decide = async (useFile: boolean) => {
    onClose();
    const error = await app.run("Đang lưu…", async () => { await api.resolveRow(kind, id, useFile); await app.reload(); });
    app.say(error || (useFile ? "Đã dùng dòng trong file." : "Đã giữ dòng hiện có."));
  };
  return (
    <Notice title="Dòng khác với file đã nhập" wide onClose={onClose}>
      <p>File đã nhập sau có một dòng trùng với dòng này nhưng khác nội dung. Dòng hiện có được giữ nguyên cho đến khi anh chọn.</p>
      <Plain label="Khác biệt" cols={cols} rows={differences(kind, header, current, offered)} />
      <p>
        <button className="btn" type="button" onClick={() => void decide(false)}><Icon name="undo" />Giữ dòng hiện có</button>{" "}
        <button className="btn primary" type="button" onClick={() => void decide(true)}><Icon name="check" />Dùng dòng trong file</button>
      </p>
    </Notice>
  );
}
