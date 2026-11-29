import * as XLSX from "xlsx";
import { saveBytes } from "./csv";
import { columnTypes } from "./columns";
import type { CellType } from "./format";
import type { FileKind } from "../types";

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const FORMATS: Partial<Record<CellType, string>> = { date: "dd/mm/yyyy", time: "hh:mm", datetime: "dd/mm/yyyy hh:mm" };

// Sample values: 2 November 2026 is the serial 46328, 17:00 is 17/24 of a day.
const DAY = 46328;
const clock = (h: number, m = 0): number => (h * 60 + m) / 1440;

/** Two example rows of the OT list, in the columns of the file; the second is an overtime that is not clocked (ticked). */
function overtimeRows(): unknown[][] {
  const row = (n: number, name: string, unit: string, day: number, start: number, end: number, minutes: number, note: string, tick: string) =>
    [n, name, "Đã duyệt", unit, day, start, end, minutes, "Tăng ca theo kế hoạch đã được phê duyệt", note, name, day - 1 + clock(9), day - 1 + clock(15), "TRƯỞNG PHÒNG", tick];
  return [
    row(1, "NGUYỄN VĂN A", "BẢO TRÌ", DAY, clock(17), clock(19), 120, "Việc ví dụ 1", ""),
    row(2, "TRẦN THỊ B", "KẾ TOÁN - HÀNH CHÍNH", DAY + 1, clock(17), clock(20, 30), 210, "Việc ví dụ 2", "x"),
  ];
}

/** A heading for a group of people and two example days of attendance, in the 54 columns of the file. */
function attendanceRows(width: number): unknown[][] {
  const day = (code: string, name: string, date: number, weekday: string) => {
    const row: unknown[] = Array.from({ length: width }, () => "");
    row[0] = code; row[1] = name; row[2] = date; row[3] = weekday; row[5] = "Hành chính"; row[6] = "X";
    row[7] = clock(8); row[8] = clock(19); row[10] = 1; row[11] = 2; row[12] = 0;
    return row;
  };
  const heading: unknown[] = Array.from({ length: width }, () => "");
  heading[0] = "BẢO TRÌ (Tổng số records: 2)";
  return [heading, day("NV001", "NGUYỄN VĂN A", DAY, "Thứ Hai"), day("NV001", "NGUYỄN VĂN A", DAY + 1, "Thứ Ba")];
}

/** The rows of a template of a file: its heading and two examples. */
export function templateRows(kind: FileKind, header: string[]): unknown[][] {
  return [header, ...(kind === "ot" ? overtimeRows() : attendanceRows(header.length))];
}

/** The rows of the holiday template. */
export const holidayTemplateRows = (): unknown[][] => [["Ngày", "Tên ngày lễ"], ["24/12/2026", "Nghỉ công ty"], ["25/12/2026", "Nghỉ công ty"]];

/** Builds a workbook with one sheet; the cells of the typed columns get the format Excel shows dates and times in. */
function workbook(rows: unknown[][], types: CellType[]): Uint8Array {
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  rows.slice(1).forEach((row, r) => row.forEach((value, c) => {
    const cell = sheet[XLSX.utils.encode_cell({ r: r + 1, c })] as XLSX.CellObject | undefined;
    const format = FORMATS[types[c] as CellType];
    if (cell && typeof value === "number" && format) cell.z = format;
  }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Sheet");
  return new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" }) as ArrayBuffer);
}

/** Saves an Excel template of one of the two files: the exact heading the app wants and two example rows. */
export function downloadTemplate(kind: FileKind, header: string[]): void {
  saveBytes(kind === "ot" ? "mau-duyet-ot.xlsx" : "mau-cham-cong.xlsx", workbook(templateRows(kind, header), columnTypes(kind)), XLSX_TYPE);
}

/** Saves an Excel template of the holidays: a date and a name per row. */
export function downloadHolidayTemplate(): void {
  saveBytes("mau-ngay-le.xlsx", workbook(holidayTemplateRows(), []), XLSX_TYPE);
}
