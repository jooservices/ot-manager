import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type DateFilter, type SelectFilter, filterActive, filterRows, forgetTables, isDateFilter, nextSort, pageCount, pageRows, searchRows, showFiltered, sortRows, tableState, uniq,
} from "./tableLogic";

interface P {
  name: string;
  dept: string;
  n: number;
  day: string;
}
const rows: P[] = [
  { name: "Đặng Thu Hoa", dept: "Bảo trì", n: 10, day: "2026-07-01" },
  { name: "Trần Minh Duy", dept: "Kho", n: 2, day: "2026-07-15" },
  { name: "An", dept: "Bảo trì", n: 33, day: "2026-08-01" },
];
const deptFilter: SelectFilter<P> = { label: "Phòng", options: () => uniq(rows, (r) => r.dept), test: (r, v) => r.dept === v };
const dayFilter: DateFilter<P> = { label: "Ngày", type: "date", get: (r) => r.day };

beforeEach(forgetTables);

describe("searchRows", () => {
  it("returns everything for an empty query", () => {
    expect(searchRows(rows, "  ", (r) => r.name)).toBe(rows);
  });
  it("ignores accents and case and needs every word", () => {
    expect(searchRows(rows, "dang hoa", (r) => r.name)).toEqual([rows[0]]);
    expect(searchRows(rows, "KHO duy", (r) => `${r.name} ${r.dept}`)).toEqual([rows[1]]);
    expect(searchRows(rows, "zzz", (r) => r.name)).toEqual([]);
  });
});

describe("filters", () => {
  it("knows which values narrow the rows", () => {
    expect(filterActive(undefined)).toBe(false);
    expect(filterActive("")).toBe(false);
    expect(filterActive("Kho")).toBe(true);
    expect(filterActive({ a: "", b: "" })).toBe(false);
    expect(filterActive({ a: "2026-07-01", b: "" })).toBe(true);
    expect(filterActive({ a: "", b: "2026-07-01" })).toBe(true);
    expect(isDateFilter(dayFilter)).toBe(true);
    expect(isDateFilter(deptFilter)).toBe(false);
  });
  it("applies a select filter only when it has a value", () => {
    expect(filterRows(rows, [deptFilter], {})).toBe(rows);
    expect(filterRows(rows, [deptFilter], { Phòng: "" })).toBe(rows);
    expect(filterRows(rows, [deptFilter], { Phòng: "Kho" })).toEqual([rows[1]]);
  });
  it("applies a date range with either end open", () => {
    expect(filterRows(rows, [dayFilter], { Ngày: { a: "2026-07-10", b: "" } })).toEqual([rows[1], rows[2]]);
    expect(filterRows(rows, [dayFilter], { Ngày: { a: "", b: "2026-07-10" } })).toEqual([rows[0]]);
    expect(filterRows(rows, [dayFilter], { Ngày: { a: "2026-07-01", b: "2026-07-15" } })).toEqual([rows[0], rows[1]]);
  });
  it("combines filters", () => {
    expect(filterRows(rows, [deptFilter, dayFilter], { Phòng: "Bảo trì", Ngày: { a: "2026-08-01", b: "" } })).toEqual([rows[2]]);
  });
});

describe("sortRows", () => {
  it("keeps the order when there is nothing to sort by", () => {
    expect(sortRows(rows, undefined, 1)).toBe(rows);
  });
  it("sorts numbers numerically and text by the Vietnamese collation", () => {
    expect(sortRows(rows, (r) => r.n, 1).map((r) => r.n)).toEqual([2, 10, 33]);
    expect(sortRows(rows, (r) => r.n, -1).map((r) => r.n)).toEqual([33, 10, 2]);
    expect(sortRows(rows, (r) => r.name, 1).map((r) => r.name)).toEqual(["An", "Đặng Thu Hoa", "Trần Minh Duy"]);
    expect(sortRows([{ v: "b" }, { v: 2 }], (r) => r.v, 1).map((r) => r.v)).toEqual([2, "b"]);
  });
});

describe("paging and options", () => {
  it("counts and cuts pages", () => {
    expect(pageCount(0, 10)).toBe(1);
    expect(pageCount(25, 10)).toBe(3);
    expect(pageRows([1, 2, 3, 4, 5], 1, 2)).toEqual([3, 4]);
  });
  it("lists the distinct values once, sorted, without blanks", () => {
    expect(uniq(rows, (r) => r.dept)).toEqual([["Bảo trì", "Bảo trì"], ["Kho", "Kho"]]);
    expect(uniq([{ v: "" }, { v: "x" }], (r) => r.v)).toEqual([["x", "x"]]);
  });
});

describe("nextSort", () => {
  it("goes ascending, descending, off", () => {
    const a = nextSort({ sort: -1, dir: 1 }, 2);
    expect(a).toEqual({ sort: 2, dir: 1 });
    const d = nextSort(a, 2);
    expect(d).toEqual({ sort: 2, dir: -1 });
    expect(nextSort(d, 2)).toEqual({ sort: -1, dir: 1 });
    expect(nextSort(d, 3)).toEqual({ sort: 3, dir: 1 });
  });
});

describe("table state", () => {
  it("is remembered per table and can be set from another screen", () => {
    expect(tableState("a")).toBe(tableState("a"));
    tableState("a").q = "x";
    showFiltered("a", { Phòng: "Kho" });
    expect(tableState("a")).toMatchObject({ q: "", f: { Phòng: "Kho" }, page: 0 });
  });
});

describe("the remembered page size", () => {
  it("opens a table with the size chosen last time, and falls back when the browser keeps nothing", async () => {
    const { rememberSize, tableState, forgetTables } = await import("./tableLogic");
    forgetTables();
    localStorage.clear();
    expect(tableState("remembered").size).toBe(10);
    rememberSize("remembered", 50);
    forgetTables();
    expect(tableState("remembered").size).toBe(50);
    forgetTables();
    const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(tableState("blocked").size).toBe(10);
    expect(() => rememberSize("blocked", 25)).not.toThrow();
    get.mockRestore();
    set.mockRestore();
  });
});
