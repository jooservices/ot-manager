import { describe, expect, it } from "vitest";
import { cellFromInput, cellInput } from "./cells";

describe("cells", () => {
  it("shows a cell as the text of an edit box", () => {
    expect(cellInput("date", 46235)).toBe("01/08/2026");
    expect(cellInput("time", 0.75)).toBe("18:00");
    expect(cellInput("text", undefined)).toBe("");
    expect(cellInput("num", null)).toBe("");
  });

  it("turns the text of an edit box back into the cell Excel keeps", () => {
    expect(cellFromInput("date", "01/08/2026")).toBe(46235);
    expect(cellFromInput("time", "18:00")).toBeCloseTo(0.75);
    expect(cellFromInput("datetime", "01/08/2026 09:00")).toBeCloseTo(46235.375);
    expect(cellFromInput("num", "210,5")).toBe(210.5);
    expect(cellFromInput("text", " An ")).toBe("An");
    expect(cellFromInput("date", "  ")).toBe("");
  });

  it("keeps what is not what the column wants, as typed, for the server to refuse", () => {
    expect(cellFromInput("date", "31/02/2026")).toBe("31/02/2026");
    expect(cellFromInput("date", "ngày")).toBe("ngày");
    expect(cellFromInput("time", "25:00")).toBe("25:00");
    expect(cellFromInput("time", "18:75")).toBe("18:75");
    expect(cellFromInput("datetime", "01/08/2026")).toBe("01/08/2026");
    expect(cellFromInput("num", "abc")).toBe("abc");
  });
});
