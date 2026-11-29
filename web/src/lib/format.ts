// Pure formatting helpers: numbers, money, dates and times the way the screens show them.

const vn = "vi-VN";

/** 150 minutes -> "2,50". */
export const hoursText = (minutes: number): string =>
  (minutes / 60).toLocaleString(vn, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 375000 -> "375.000". */
export const moneyText = (n: number): string => n.toLocaleString(vn);

/** The whole number typed in a money box, ignoring the dots and anything else that is not a digit; 0 when empty. */
export const moneyValue = (text: string): number => parseInt(text.replace(/\D/g, ""), 10) || 0;

/** A decimal number with at most two digits after the comma. */
export const numberText = (n: number): string => (Number.isInteger(n) ? String(n) : n.toLocaleString(vn, { maximumFractionDigits: 2 }));

const pad = (n: number): string => String(n).padStart(2, "0");

/** "2026-07-01" -> "01/07/2026". */
export const isoToVn = (iso: string): string => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** "01/07/2026" -> "2026-07-01"; "" when the text is not a date. */
export const vnToIso = (text: string): string => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text.trim());
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

export const weekdayNames = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"] as const;

/** 202607 -> "Tháng 7/2026". */
export const monthLabel = (month: number): string => `Tháng ${month % 100}/${Math.floor(month / 100)}`;

const EXCEL_EPOCH = 25569;
const DAY_MS = 86_400_000;

/** An Excel date serial as a UTC date. */
export const serialToDate = (serial: number): Date => new Date(Math.round((serial - EXCEL_EPOCH) * DAY_MS));

export const serialDate = (serial: number): string => {
  const d = serialToDate(Math.floor(serial));
  return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
};

export const serialTime = (serial: number): string => {
  const minutes = Math.round((serial % 1) * 1440) % 1440;
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
};

export type CellType = "text" | "num" | "date" | "time" | "datetime";

/** One cell of an imported file as text, by the type of its column. */
export const cellText = (type: CellType, value: string | number | null): string => {
  if (value === "" || value === null) return "";
  if (typeof value === "string") return value;
  switch (type) {
    case "date":
      return serialDate(value);
    case "time":
      return serialTime(value);
    case "datetime":
      return `${serialDate(value)} ${serialTime(value)}`;
    default:
      return numberText(value);
  }
};

/** Takes the month of a date serial as 202607. */
export const monthOfSerial = (serial: number): number => {
  const d = serialToDate(Math.floor(serial));
  return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
};

/** Removes accents and case, so "Đặng" matches "dang". */
export const fold = (s: string): string =>
  s
    .normalize("NFD")
    .replace(/\p{Mn}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();

/** An Excel date serial as an ISO day, "2026-07-01". */
export const serialIso = (serial: number): string => serialToDate(Math.floor(serial)).toISOString().slice(0, 10);

/** A moment from the server (RFC 3339) as the person's local "dd/mm/yyyy hh:mm:ss". */
export function timestampText(iso: string, seconds = true): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}${seconds ? `:${p(d.getSeconds())}` : ""}`;
}

/** The local calendar day of a moment from the server, as "yyyy-mm-dd". */
export function localDay(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** A department name reduced to what identifies it: "Phòng Bảo trì" and "BẢO TRÌ" both become "bao tri". */
export const deptKey = (name: string): string => fold(name).replace(/^(phong|ban)\s+/, "").replace(/\s+/g, " ").trim();
