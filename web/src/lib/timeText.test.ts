import { describe, expect, it } from "vitest";
import { maskTime, validNumber, validTime } from "./timeText";

describe("timeText", () => {
  it("groups typed digits as hh:mm", () => {
    expect(maskTime("1")).toBe("1");
    expect(maskTime("173")).toBe("17:3");
    expect(maskTime("17:30pm")).toBe("17:30");
    expect(maskTime("123456")).toBe("12:34");
  });
  it("accepts only real times", () => {
    for (const ok of ["00:00", "08:05", "23:59"]) expect(validTime(ok)).toBe(true);
    for (const bad of ["", "24:00", "25:00", "12:60", "7:30", "12:3"]) expect(validTime(bad)).toBe(false);
  });
  it("accepts digits with a decimal comma or point", () => {
    for (const ok of ["0", "210", "210,5", " 2.5 "]) expect(validNumber(ok)).toBe(true);
    for (const bad of ["", "abc", "-1", "1,", "1e3"]) expect(validNumber(bad)).toBe(false);
  });
});
