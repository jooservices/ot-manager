import type { ReactNode } from "react";
import { IconButton } from "./Table";

/** The icons at the end of a row: edit and delete, with a reason when delete is not possible. */
export function RowActions({ onEdit, onDelete, editLabel = "Sửa", blocked, children }: { onEdit: () => void; onDelete: () => void; editLabel?: string; blocked?: string; children?: ReactNode }) {
  return (
    <span className="acts-cell">
      <IconButton label={editLabel} icon="edit" onClick={onEdit} />
      <IconButton label="Xóa" icon="del" danger disabled={blocked !== undefined} onClick={onDelete} />
      {blocked !== undefined && <span className="why">{blocked}</span>}
      {children}
    </span>
  );
}
