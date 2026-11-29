import { describe, expect, it } from "vitest";
import { attendanceVisible, columnTypes } from "./columns";

describe("columns", () => {
  it("has a type for every column of each file", () => {
    expect(columnTypes("ot")).toHaveLength(15);
    expect(columnTypes("bcc")).toHaveLength(55);
  });
  it("knows the dates and times of the attendance file", () => {
    const types = columnTypes("bcc");
    expect([types[2], types[7], types[8], types[0], types[11]]).toEqual(["date", "time", "time", "text", "num"]);
  });
  it("lists the default visible attendance columns", () => {
    expect(attendanceVisible).toContain("OT đêm");
  });
});
