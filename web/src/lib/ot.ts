import type { DetailRow } from "../types";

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
