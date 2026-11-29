import * as XLSX from "xlsx";
import { EXCEL_EXTENSIONS, MAX_FILE_BYTES } from "./columns";

/** What is wrong with a chosen file before it is even read; an empty list means it can be read. */
export function fileProblems(name: string, size: number): string[] {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  const problems: string[] = [];
  if (!EXCEL_EXTENSIONS.includes(ext)) problems.push("Chỉ nhận file Excel: .xls, .xlsx, .xlsm hoặc .xlsb.");
  if (size > MAX_FILE_BYTES) problems.push("File lớn hơn 20 MB.");
  return problems;
}

/** The cells of the first sheet, row by row, as the workbook holds them (dates and times stay numbers). */
export async function readSheet(data: ArrayBuffer): Promise<unknown[][]> {
  const book = XLSX.read(data, { type: "array" });
  const sheet = book.Sheets[book.SheetNames[0] as string] as XLSX.WorkSheet; // a readable workbook always has a sheet
  return XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "" });
}
