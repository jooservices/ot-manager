import type { DetailRow, SummaryRow } from "../types";

export const TYPE_NAME: Record<string, string> = { ordinary: "Thường", rest: "Nghỉ", holiday: "Lễ" };
export const BAND_NAME = ["0h–6h", "6h–22h", "22h–24h"];
const TYPE_ORDER = ["ordinary", "rest", "holiday"];

/** How much of the monthly OT cap a person has used: 0.8 is 80%, 1 is the whole cap. */
export const capShare = (minutes: number, capHours: number): number => minutes / 60 / capHours;

/** From this share of the cap on, the person is told they are close to it. */
export const NEAR_CAP = 0.8;

/** A pay coefficient with one decimal and a comma: 1,5 and 2,0. */
export const coefText = (c: number): string => c.toLocaleString("vi-VN", { minimumFractionDigits: 1 });

/** The hours of one kind of day and time band paid at one coefficient, and the money they earn. */
export interface PayLine {
  type: string;
  band: number;
  coef: number;
  minutes: number;
  money: number;
}

/** Adds up the segments of the registrations by kind of day, time band and coefficient: the lines of a pay slip. */
export function payLines(rows: DetailRow[]): PayLine[] {
  const lines = new Map<string, PayLine>();
  for (const s of rows.flatMap((r) => r.segments)) {
    const key = `${s.type}|${s.band}|${s.coef}`;
    const line = lines.get(key) ?? { type: s.type, band: s.band, coef: s.coef, minutes: 0, money: 0 };
    line.minutes += s.minutes;
    line.money += s.money;
    lines.set(key, line);
  }
  return [...lines.values()].sort((a, b) => TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) || a.band - b.band || a.coef - b.coef);
}

/** How much attention a row of the calculation needs: "bad" is wrong figures, "warn" is figures to look at again. */
export type Flag = "bad" | "warn" | "";

/** The note of a registration whose part without attendance was approved. */
export const APPROVED_NOTE = "Gồm phần không chấm công đã duyệt";

/** A registration whose figures are wrong (nobody matches it, or hours without money) or worth another look. */
export function detailFlag(r: DetailRow): Flag {
  if (r.employeeId === 0 || (r.minutes > 0 && r.money === 0)) return "bad";
  const excess = r.dayExcess > 0 || r.monthExcess > 0 || r.yearExcess > 0;
  const fine = r.note === "Đủ giờ duyệt" || (r.unclockedPaid && r.note === APPROVED_NOTE);
  return r.late || r.minutes === 0 || r.extra > 0 || !fine || excess ? "warn" : "";
}

/** A person whose pay cannot be right (hours but no hourly pay) or who is close to or over a cap. */
export function summaryFlag(r: SummaryRow, monthCapHours: number): Flag {
  if (r.minutes > 0 && r.hourly === 0) return "bad";
  return capShare(r.minutes, monthCapHours) >= NEAR_CAP || r.taxable > 0 ? "warn" : "";
}

/** What is wrong with a person, in words; empty when nothing is. */
export function summaryNote(r: SummaryRow, monthCapHours: number): string {
  if (r.minutes > 0 && r.hourly === 0) return "Chưa có lương nên chưa tính được tiền";
  if (capShare(r.minutes, monthCapHours) >= 1) return "Đã chạm mốc OT tháng";
  if (capShare(r.minutes, monthCapHours) >= NEAR_CAP) return "Gần mốc OT tháng";
  return r.taxable > 0 ? "Có giờ chịu thuế" : "";
}
