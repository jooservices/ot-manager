import { Notice } from "../components/Dialog";
import { Plain } from "../components/Plain";
import { shownCell } from "../lib/columns";
import type { Col } from "../lib/tableLogic";
import type { FileKind, ImportBatch, Row } from "../types";
import { timestampText } from "../lib/format";

interface Line {
  column: string;
  value: string;
}

const cols: Col<Line>[] = [
  { label: "Cột", cell: (l) => l.column },
  { label: "Giá trị", cell: (l) => l.value },
];

/** Every cell of one stored row, one line per column, and the import it came from. */
export function RowDetail({ kind, header, row, batch, onClose }: { kind: FileKind; header: string[]; row: Row; batch: ImportBatch | undefined; onClose: () => void }) {
  const lines = header.map((column, i): Line => ({ column, value: shownCell(kind, i, row) }));
  return (
    <Notice title="Chi tiết dòng" wide onClose={onClose}>
      <p className="muted">{batch ? `Nhập từ file “${batch.name}” lúc ${timestampText(batch.at, false)}.` : "Nhập từ trước khi ứng dụng ghi lại từng lần nhập."}</p>
      <Plain label="Chi tiết dòng" cols={cols} rows={lines} />
    </Notice>
  );
}
