import { type CellType, cellText } from "./format";
import type { FileKind, Row } from "../types";

// The column types of the two Excel files (the header comes from the server).

const otTypes: CellType[] = ["num", "text", "text", "text", "date", "time", "time", "num", "text", "text", "text", "datetime", "datetime", "text", "text"];

const attendanceTypes = (): CellType[] => {
  const types: CellType[] = Array.from({ length: 54 }, () => "num");
  for (const i of [0, 1, 3, 4, 5, 6, 9, 49]) types[i] = "text";
  types[2] = "date";
  types[7] = "time";
  types[8] = "time";
  return types;
};

const bccTypes = attendanceTypes();

/** The type of each column of a file; the attendance file has one more text column, the department group. */
/** A cell of a stored row the way the tables show it; "—" when it is empty. */
export const shownCell = (kind: FileKind, i: number, row: Row): string => cellText(columnTypes(kind)[i] as CellType, row[i] ?? "") || "—";

export const columnTypes = (kind: FileKind): CellType[] => (kind === "ot" ? otTypes : [...bccTypes, "text"]);

/** The attendance columns shown by default; the others are in the column chooser. */
export const attendanceVisible = ["Mã NV", "Họ và Tên", "Ngày", "Thứ", "Ký hiệu", "TG Đến", "TG Về", "OT ngày", "OT đêm"];

/** The extra column added to the attendance rows. */
export const GROUP_COLUMN = "Nhóm";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const EXCEL_EXTENSIONS = ["xls", "xlsx", "xlsm", "xlsb"];
