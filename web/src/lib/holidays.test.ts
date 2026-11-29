import { describe, expect, it } from "vitest";
import { holidayOfRow, holidaysOfSheet } from "./holidays";

describe("holidayOfRow", () => {
  it("reads an Excel date, a typed date or an ISO date with a name", () => {
    expect(holidayOfRow([46380, " Nghỉ công ty "])).toEqual({ day: "2026-12-24", name: "Nghỉ công ty" });
    expect(holidayOfRow(["25/12/2026", "Noel"])).toEqual({ day: "2026-12-25", name: "Noel" });
    expect(holidayOfRow(["2026-12-26", "Nghỉ"])).toEqual({ day: "2026-12-26", name: "Nghỉ" });
  });

  it("gives nothing for a row without a date or without a name", () => {
    expect(holidayOfRow(["Ngày", "Tên"])).toBeNull();
    expect(holidayOfRow([46380, ""])).toBeNull();
    expect(holidayOfRow([46380, 5])).toBeNull();
    expect(holidayOfRow([12, "x"])).toBeNull();
    expect(holidayOfRow([])).toBeNull();
  });
});

describe("holidaysOfSheet", () => {
  it("skips the heading, empty rows and counts the rows it could not read", () => {
    const sheet = [["Ngày", "Tên"], [46380, "A"], ["", ""], [null, undefined], ["xx", "B"], ["01/01/2027", "Tết"]];
    expect(holidaysOfSheet(sheet)).toEqual({ found: [{ day: "2026-12-24", name: "A" }, { day: "2027-01-01", name: "Tết" }], skipped: 1 });
  });
});
