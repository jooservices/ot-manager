import { describe, expect, it } from "vitest";
import {
  type Column, type DateFilter, type SelectFilter, actionsColumn, distinct, filterActive, filterRows, nextSort, pageCount, pageRows, rangeEnd, searchRows, sortRows,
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
const byName: Column<P> = { id: "name", label: "Tên", value: (r) => r.name };
const byN: Column<P> = { id: "n", label: "N", value: (r) => r.n };
const deptFilter: SelectFilter<P> = { id: "dept", label: "Phòng", kind: "select", options: (r) => distinct(r, (x) => x.dept), test: (r, v) => r.dept === v };
const dayFilter: DateFilter<P> = { id: "day", label: "Ngày", kind: "date", get: (r) => r.day };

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

describe("filterRows", () => {
  it("applies a select filter only when it has a value", () => {
    expect(filterRows(rows, [deptFilter], {})).toBe(rows);
    expect(filterRows(rows, [deptFilter], { dept: "" })).toBe(rows);
    expect(filterRows(rows, [deptFilter], { dept: "Kho" })).toEqual([rows[1]]);
  });
  it("applies a date range with either end open", () => {
    expect(filterRows(rows, [dayFilter], { day: { from: "2026-07-10", to: "" } })).toEqual([rows[1], rows[2]]);
    expect(filterRows(rows, [dayFilter], { day: { from: "", to: "2026-07-10" } })).toEqual([rows[0]]);
    expect(filterRows(rows, [dayFilter], { day: { from: "2026-07-01", to: "2026-07-15" } })).toEqual([rows[0], rows[1]]);
    expect(filterRows(rows, [dayFilter], { day: "wrong" })).toBe(rows);
    expect(filterRows(rows, [deptFilter], { dept: { from: "", to: "" } })).toBe(rows);
  });
  it("combines filters", () => {
    expect(filterRows(rows, [deptFilter, dayFilter], { dept: "Bảo trì", day: { from: "2026-08-01", to: "" } })).toEqual([rows[2]]);
  });
});

describe("sortRows", () => {
  it("keeps the order when there is no column", () => {
    expect(sortRows(rows, undefined, "asc")).toBe(rows);
  });
  it("sorts numbers numerically and text by the Vietnamese collation", () => {
    expect(sortRows(rows, byN, "asc").map((r) => r.n)).toEqual([2, 10, 33]);
    expect(sortRows(rows, byN, "desc").map((r) => r.n)).toEqual([33, 10, 2]);
    expect(sortRows(rows, byName, "asc").map((r) => r.name)).toEqual(["An", "Đặng Thu Hoa", "Trần Minh Duy"]);
  });
  it("does not change the input", () => {
    const copy = [...rows];
    sortRows(rows, byN, "desc");
    expect(rows).toEqual(copy);
  });
  it("sorts mixed text and numbers as text", () => {
    const mixed: Column<{ v: string | number }> = { id: "v", label: "v", value: (r) => r.v };
    expect(sortRows([{ v: "b" }, { v: 2 }], mixed, "asc").map((r) => r.v)).toEqual([2, "b"]);
  });
});

describe("paging", () => {
  it("counts at least one page", () => {
    expect(pageCount(0, 10)).toBe(1);
    expect(pageCount(25, 10)).toBe(3);
  });
  it("cuts a page", () => {
    expect(pageRows([1, 2, 3, 4, 5], 1, 2)).toEqual([3, 4]);
    expect(pageRows([1, 2, 3], 5, 2)).toEqual([]);
  });
});

describe("distinct", () => {
  it("lists the values once, sorted, without blanks", () => {
    expect(distinct(rows, (r) => r.dept)).toEqual([["Bảo trì", "Bảo trì"], ["Kho", "Kho"]]);
    expect(distinct([{ v: "" }, { v: "x" }], (r) => r.v)).toEqual([["x", "x"]]);
  });
});

describe("nextSort", () => {
  it("goes ascending, descending, off", () => {
    const a = nextSort(null, "n");
    expect(a).toEqual({ id: "n", dir: "asc" });
    const d = nextSort(a, "n");
    expect(d).toEqual({ id: "n", dir: "desc" });
    expect(nextSort(d, "n")).toBeNull();
    expect(nextSort(d, "other")).toEqual({ id: "other", dir: "asc" });
  });
});

describe("filter values", () => {
  it("knows which values narrow the rows", () => {
    expect(filterActive(undefined)).toBe(false);
    expect(filterActive("")).toBe(false);
    expect(filterActive("Kho")).toBe(true);
    expect(filterActive({ from: "", to: "" })).toBe(false);
    expect(filterActive({ from: "2026-07-01", to: "" })).toBe(true);
    expect(filterActive({ from: "", to: "2026-07-01" })).toBe(true);
  });
  it("reads one end of a range", () => {
    expect(rangeEnd({ from: "a", to: "b" }, "to")).toBe("b");
    expect(rangeEnd(undefined, "from")).toBe("");
    expect(rangeEnd("text", "from")).toBe("");
  });
});

describe("actionsColumn", () => {
  it("has no value to sort by and draws what it is given", () => {
    const column = actionsColumn<P>((r) => r.name);
    expect(column.value(rows[0] as P)).toBe("");
    expect(column.render?.(rows[0] as P)).toBe("Đặng Thu Hoa");
  });
});
