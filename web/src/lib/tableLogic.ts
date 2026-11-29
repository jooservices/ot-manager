import type { ReactNode } from "react";
import { fold } from "./format";

// The behaviour of every table of the application, apart from how it is drawn.

export interface Col<R> {
  label: string;
  /** "num" right-aligns the column. */
  cls?: string;
  tip?: string;
  /** A short remark shown in the column chooser. */
  note?: string;
  /** The value rows are sorted by; a column without one cannot be sorted. */
  sort?: (row: R) => string | number;
  cell: (row: R, n: number) => ReactNode;
  /** The cell as plain text for the CSV export; a column without it is left out of the export. */
  text?: (row: R, n: number) => string;
  total?: (rows: R[]) => ReactNode;
}

export interface SelectFilter<R> {
  label: string;
  options: () => [string, string][];
  test: (row: R, value: string) => boolean;
}
export interface DateFilter<R> {
  label: string;
  type: "date";
  /** The ISO day of the row. */
  get: (row: R) => string;
}
export type Filter<R> = SelectFilter<R> | DateFilter<R>;
export interface DateRange {
  a: string;
  b: string;
}
export type FilterValue = string | DateRange | undefined;
export type FilterValues = Record<string, FilterValue>;

export const isDateFilter = <R,>(f: Filter<R>): f is DateFilter<R> => "type" in f;

/** True when a filter value narrows the rows. */
export const filterActive = (value: FilterValue): boolean => (typeof value === "string" ? value !== "" : value !== undefined && (value.a !== "" || value.b !== ""));

/** Rows that contain every word of the query, ignoring accents and case. */
export function searchRows<R>(rows: R[], query: string, text: (row: R) => string): R[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return rows;
  return rows.filter((row) => {
    const haystack = fold(text(row));
    return words.every((w) => haystack.includes(w));
  });
}

/** Rows that pass every filter that has a value. */
export function filterRows<R>(rows: R[], filters: Filter<R>[], values: FilterValues): R[] {
  return filters.reduce((left, f) => {
    const v = values[f.label];
    if (!filterActive(v)) return left;
    if (isDateFilter(f)) {
      const { a, b } = v as DateRange;
      return left.filter((r) => (!a || f.get(r) >= a) && (!b || f.get(r) <= b));
    }
    return left.filter((r) => f.test(r, v as string));
  }, rows);
}

const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

/** A sorted copy (dir 1 ascending, -1 descending); rows that are equal keep their order. */
export function sortRows<R>(rows: R[], by: ((row: R) => string | number) | undefined, dir: 1 | -1): R[] {
  if (!by) return rows;
  return [...rows].sort((a, b) => {
    const x = by(a);
    const y = by(b);
    return dir * (typeof x === "number" && typeof y === "number" ? x - y : collator.compare(String(x), String(y)));
  });
}

export const pageCount = (total: number, size: number): number => Math.max(1, Math.ceil(total / size));
export const pageRows = <R,>(rows: R[], page: number, size: number): R[] => rows.slice(page * size, page * size + size);

/** The distinct non-empty values of a column as filter options, sorted. */
export function uniq<R>(rows: R[], get: (row: R) => string): [string, string][] {
  return [...new Set(rows.map(get).filter((v) => v !== ""))].sort((a, b) => collator.compare(a, b)).map((v) => [v, v]);
}

/** The three states of a header click: ascending, descending, off. */
export function nextSort(current: { sort: number; dir: 1 | -1 }, column: number): { sort: number; dir: 1 | -1 } {
  if (current.sort === column && current.dir === 1) return { sort: column, dir: -1 };
  if (current.sort === column) return { sort: -1, dir: 1 };
  return { sort: column, dir: 1 };
}

/** What a table remembers while the user moves between screens. */
export interface TableState {
  sort: number;
  dir: 1 | -1;
  q: string;
  f: FilterValues;
  page: number;
  size: number;
  cols: string[] | null;
}

const states = new Map<string, TableState>();

const sizeKey = (id: string): string => `ot-manager:size:${id}`;

/** The page size the person chose last time for a table, or 10; a browser that keeps nothing gives 10. */
function rememberedSize(id: string): number {
  try {
    return Number(localStorage.getItem(sizeKey(id))) || 10;
  } catch {
    return 10;
  }
}

/** Keeps the page size a person chose, so that the table opens with it next time. */
export function rememberSize(id: string, size: number): void {
  try {
    localStorage.setItem(sizeKey(id), String(size));
  } catch {
    // the choice then lasts only until the page is closed
  }
}

export function tableState(id: string): TableState {
  let s = states.get(id);
  if (!s) {
    s = { sort: -1, dir: 1, q: "", f: {}, page: 0, size: rememberedSize(id), cols: null };
    states.set(id, s);
  }
  return s;
}

/** Shows a table filtered the way another screen asked, with the search and sort cleared. */
export function showFiltered(id: string, filters: FilterValues): void {
  Object.assign(tableState(id), { sort: -1, dir: 1, q: "", f: filters, page: 0 });
}

/** Forgets every table's state (tests). */
export const forgetTables = (): void => states.clear();
