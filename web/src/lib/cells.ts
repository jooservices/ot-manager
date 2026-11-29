import type { CellType } from "./format";
import { cellText } from "./format";
import type { Cell } from "../types";

const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const DAY_MS = 86_400_000;

/** "01/07/2026" as an Excel date serial; NaN when the text is not a real date. */
const dateSerial = (text: string): number => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const [d, mo, y] = [Number(m?.[1]), Number(m?.[2]), Number(m?.[3])];
  const ms = Date.UTC(y, mo - 1, d);
  const real = new Date(ms);
  return m && real.getUTCFullYear() === y && real.getUTCMonth() === mo - 1 && real.getUTCDate() === d ? (ms - EXCEL_EPOCH_MS) / DAY_MS : NaN;
};

/** "17:30" as the fraction of a day Excel keeps; NaN when the text is not a time. */
const timeFraction = (text: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text);
  const [h, mi] = [Number(m?.[1]), Number(m?.[2])];
  return m && h < 24 && mi < 60 ? (h * 60 + mi) / 1440 : NaN;
};

/** A cell of a file as the text of an edit box; empty for an empty cell. */
export const cellInput = (type: CellType, value: Cell | undefined): string => cellText(type, value ?? "");

/**
 * The cell an edit box stands for: nothing for an empty box, an Excel number for a date or time, a number for a
 * number. Text that is not what the column wants is kept as typed, so that the server can say what is wrong.
 */
export function cellFromInput(type: CellType, text: string): Cell {
  const t = text.trim();
  if (t === "") return "";
  const [day, time = ""] = t.split(" ");
  const parsed =
    type === "date" ? dateSerial(t)
    : type === "time" ? timeFraction(t)
    : type === "datetime" ? dateSerial(day as string) + timeFraction(time)
    : type === "num" ? Number(t.replace(",", "."))
    : NaN;
  return type === "text" || Number.isNaN(parsed) ? t : parsed;
}
