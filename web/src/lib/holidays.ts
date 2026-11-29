import { serialIso, vnToIso } from "./format";

/** A holiday read from a row of a file. */
export interface HolidayRow {
  day: string; // ISO
  name: string;
}

/** One row of a sheet as a holiday: a date (an Excel date, dd/mm/yyyy or yyyy-mm-dd) and a name; null when it is not one. */
export function holidayOfRow(row: unknown[]): HolidayRow | null {
  const [when, what] = row;
  const text = typeof when === "string" ? when.trim() : "";
  const day = typeof when === "number" && when > 30000 ? serialIso(when) : /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : vnToIso(text);
  const name = typeof what === "string" ? what.trim() : "";
  return day && name ? { day, name } : null;
}

/** The holidays of a sheet, and how many non-empty rows (after a heading row) could not be read. */
export function holidaysOfSheet(rows: unknown[][]): { found: HolidayRow[]; skipped: number } {
  const found: HolidayRow[] = [];
  let skipped = 0;
  rows.slice(1).forEach((row) => {
    const holiday = holidayOfRow(row);
    if (holiday) found.push(holiday);
    else if (row.some((c) => c !== "" && c !== null && c !== undefined)) skipped += 1;
  });
  return { found, skipped };
}
