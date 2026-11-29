import { useState } from "react";
import { Confirm, Notice } from "../components/Dialog";
import { Plain } from "../components/Plain";
import { IconButton } from "../components/Table";
import { timestampText } from "../lib/format";
import type { Col } from "../lib/tableLogic";
import type { ImportBatch } from "../types";

/** Every import that still has rows, newest first, each with a way to remove the rows it added. */
export function ImportHistory({ batches, onRemove, onClose }: { batches: ImportBatch[]; onRemove: (batch: ImportBatch) => void; onClose: () => void }) {
  const [asking, setAsking] = useState<ImportBatch | null>(null);
  const cols: Col<ImportBatch>[] = [
    { label: "Tệp", cell: (b) => b.name },
    { label: "Thời điểm", cell: (b) => timestampText(b.at, false) },
    { label: "Số dòng còn lại", cell: (b) => b.rows },
    { label: "Thao tác", cell: (b) => <IconButton label={`Xóa lần nhập ${b.name}`} icon="del" danger onClick={() => setAsking(b)} /> },
  ];
  return (
    <>
      <Notice title="Lịch sử nhập" wide onClose={onClose}>
        {batches.length ? <Plain label="Lịch sử nhập" cols={cols} rows={[...batches].reverse()} /> : <p className="muted">Chưa có lần nhập nào được ghi lại.</p>}
      </Notice>
      {asking && (
        <Confirm title="Xóa lần nhập" onClose={() => setAsking(null)} onYes={() => { onRemove(asking); onClose(); }}>
          Xóa {asking.rows} dòng của lần nhập file “{asking.name}” lúc {timestampText(asking.at, false)}? Các dòng nhập ở lần khác không bị ảnh hưởng.
        </Confirm>
      )}
    </>
  );
}
