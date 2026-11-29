import type { ReactNode } from "react";
import { fold } from "./format";

// The behaviour of every table of the application, apart from how it is drawn: search, filter row, sort, paging.

export type SortDir = "asc" | "desc";

export interface Column<R> {
  id: string;
  label: string;
  align?: "left" | "right";
  tip?: string;
  /** The plain value: what is sorted, searched and exported. */
  value: (row: R) => string | number;
  /** How the cell is drawn when it is not just the value. */
  render?: (row: R) => ReactNode;
  /** The cell of the totals row. */
  total?: (rows: R[]) => ReactNode;
  /** Hidden until chosen in the column chooser. */
  hidden?: boolean;
}

export interface SelectFilter<R> {
  id: string;
  label: string;
  kind: "select";
  options: (rows: R[]) => [string, string][];
  test: (row: R, value: string) => boolean;
}
export interface DateFilter<R> {
  id: string;
  label: string;
  kind: "date";
  /** The ISO day of the row. */
  get: (row: R) => string;
}
export type Filter<R> = SelectFilter<R> | DateFilter<R>;
export interface DateRange {
  from: string;
  to: string;
}
export type FilterValues = Record<string, string | DateRange | undefined>;

/** Rows whose text contains every word of the query, ignoring accents and case. */
export function searchRows<R>(rows: R[], query: string, text: (row: R) => string): R[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return rows;
  return rows.filter((row) => {
    const haystack = fold(text(row));
    return words.every((w) => haystack.includes(w));
  });
}

const inRange = (iso: string, { from, to }: DateRange): boolean => (!from || iso >= from) && (!to || iso <= to);

/** Rows that pass every filter that has a value. */
export function filterRows<R>(rows: R[], filters: Filter<R>[], values: FilterValues): R[] {
  return filters.reduce((left, f) => {
    const v = values[f.id];
    if (f.kind === "select") return v && typeof v === "string" ? left.filter((r) => f.test(r, v)) : left;
    return v && typeof v === "object" ? left.filter((r) => inRange(f.get(r), v)) : left;
  }, rows);
}

const collator = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

const compare = (a: string | number, b: string | number): number =>
  typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b));

/** A sorted copy; rows that are equal keep their order. */
export function sortRows<R>(rows: R[], column: Column<R> | undefined, dir: SortDir): R[] {
  if (!column) return rows;
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => sign * compare(column.value(a), column.value(b)));
}

export const pageCount = (total: number, size: number): number => Math.max(1, Math.ceil(total / size));

export function pageRows<R>(rows: R[], page: number, size: number): R[] {
  return rows.slice(page * size, page * size + size);
}

/** The distinct values of a column as filter options, sorted by their label. */
export function distinct<R>(rows: R[], get: (row: R) => string): [string, string][] {
  const seen = [...new Set(rows.map(get).filter((v) => v !== ""))];
  return seen.sort((a, b) => collator.compare(a, b)).map((v) => [v, v]);
}

/** Moves through the three states of a header click: ascending, descending, off. */
export function nextSort(current: { id: string; dir: SortDir } | null, id: string): { id: string; dir: SortDir } | null {
  if (!current || current.id !== id) return { id, dir: "asc" };
  return current.dir === "asc" ? { id, dir: "desc" } : null;
}

/** True when a filter value narrows the rows. */
export const filterActive = (value: FilterValues[string]): boolean => (typeof value === "string" ? value !== "" : value !== undefined && (value.from !== "" || value.to !== ""));

/** One end of a date-range filter value, "" when none is set. */
export const rangeEnd = (value: FilterValues[string], end: keyof DateRange): string => (typeof value === "object" ? value[end] : "");

/** The "actions" column: icons for edit and delete; it has no value to sort or search by. */
export const actionsColumn = <R,>(render: (row: R) => ReactNode): Column<R> => ({ id: "actions", label: "Thao tác", value: () => "", render });
