import { describe, expect, it } from "vitest";
import {
  cellText, deptKey, localDay, timestampText, fold, hoursText, isoToVn, moneyText, monthLabel, monthOfSerial, numberText, serialDate, serialTime, vnToIso, weekdayNames,
} from "./format";

describe("format", () => {
  it("shows hours with two decimals and a comma", () => {
    expect(hoursText(150)).toBe("2,50");
    expect(hoursText(0)).toBe("0,00");
  });
  it("shows money with dots", () => {
    expect(moneyText(375000)).toBe("375.000");
  });
  it("shows whole numbers plainly and others with at most two decimals", () => {
    expect(numberText(4)).toBe("4");
    expect(numberText(4.345)).toBe("4,35");
  });
  it("converts dates between ISO and Vietnamese form", () => {
    expect(isoToVn("2026-07-01")).toBe("01/07/2026");
    expect(vnToIso("01/07/2026")).toBe("2026-07-01");
    expect(vnToIso(" 1/7/2026 ")).toBe("");
  });
  it("names the weekdays and months", () => {
    expect(weekdayNames[3]).toBe("Thứ Tư");
    expect(monthLabel(202607)).toBe("Tháng 7/2026");
  });
  it("reads Excel serials", () => {
    expect(serialDate(46204)).toBe("01/07/2026");
    expect(serialDate(46204.9)).toBe("01/07/2026");
    expect(serialTime(46204.75)).toBe("18:00");
    expect(serialTime(46204.99999)).toBe("00:00");
    expect(monthOfSerial(46204)).toBe(202607);
  });
  it("formats cells by column type", () => {
    expect(cellText("date", 46204)).toBe("01/07/2026");
    expect(cellText("time", 0.75)).toBe("18:00");
    expect(cellText("datetime", 46204.75)).toBe("01/07/2026 18:00");
    expect(cellText("num", 4.5)).toBe("4,5");
    expect(cellText("text", "abc")).toBe("abc");
    expect(cellText("num", "")).toBe("");
    expect(cellText("num", null)).toBe("");
  });
  it("reduces a department name to what identifies it", () => {
    expect(deptKey("Phòng Bảo trì")).toBe("bao tri");
    expect(deptKey("BẢO  TRÌ")).toBe("bao tri");
    expect(deptKey("Ban Giám đốc")).toBe("giam doc");
    expect(deptKey("Kho vận")).toBe("kho van");
  });
  it("folds accents and case", () => {
    expect(fold("Đặng Thu Hoa")).toBe("dang thu hoa");
    expect(fold("ĐẶNG")).toBe("dang");
  });
});

describe("moments from the server", () => {
  const moment = new Date(2026, 10, 30, 9, 5, 7).toISOString();
  it("are shown in local time", () => {
    expect(timestampText(moment)).toBe("30/11/2026 09:05:07");
    expect(localDay(moment)).toBe("2026-11-30");
  });
});
