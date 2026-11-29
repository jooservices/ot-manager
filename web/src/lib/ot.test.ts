import { describe, expect, it } from "vitest";
import { detailRow } from "../test/fixtures";
import { detailFlag, payLines, summaryFlag, summaryNote } from "./ot";
import { summaryRow } from "../test/fixtures";

const seg = (type: string, band: number, coef: number, minutes: number, money: number) => ({ day: "2026-08-03", band, type, coef, minutes, dayExcess: 0, monthExcess: 0, yearExcess: 0, taxable: 0, money, taxMoney: 0 });

describe("payLines", () => {
  it("adds up the segments of every registration by kind of day, band and coefficient", () => {
    const lines = payLines([
      detailRow({ segments: [seg("ordinary", 1, 1.5, 120, 300), seg("ordinary", 2, 2.1, 30, 75)] }),
      detailRow({ segments: [seg("ordinary", 1, 1.5, 60, 150)] }),
    ]);
    expect(lines).toEqual([
      { type: "ordinary", band: 1, coef: 1.5, minutes: 180, money: 450 },
      { type: "ordinary", band: 2, coef: 2.1, minutes: 30, money: 75 },
    ]);
  });

  it("lists ordinary days before rest days before holidays, then by band and coefficient", () => {
    const lines = payLines([detailRow({ segments: [seg("holiday", 1, 3, 60, 1), seg("rest", 2, 2.7, 60, 1), seg("rest", 1, 2.7, 60, 1), seg("ordinary", 1, 2, 60, 1), seg("ordinary", 1, 1.5, 60, 1)] })]);
    expect(lines.map((l) => `${l.type}${l.band}${l.coef}`)).toEqual(["ordinary11.5", "ordinary12", "rest12.7", "rest22.7", "holiday13"]);
  });

  it("gives nothing for registrations without paid time", () => {
    expect(payLines([detailRow({ segments: [] })])).toEqual([]);
  });
});

describe("the flags of the calculation", () => {
  it("marks registrations that cannot be right and the ones to look at again", () => {
    expect(detailFlag(detailRow({ note: "Đủ giờ duyệt", extra: 0, dayExcess: 0 }))).toBe("");
    expect(detailFlag(detailRow({ employeeId: 0 }))).toBe("bad");
    expect(detailFlag(detailRow({ money: 0 }))).toBe("bad");
    expect(detailFlag(detailRow({ late: true, note: "Đủ giờ duyệt", extra: 0, dayExcess: 0 }))).toBe("warn");
    expect(detailFlag(detailRow({ minutes: 0, money: 0, note: "Đủ giờ duyệt", extra: 0, dayExcess: 0 }))).toBe("warn");
    expect(detailFlag(detailRow({ note: "Thực tế ít hơn giờ duyệt", extra: 0, dayExcess: 0 }))).toBe("warn");
    expect(detailFlag(detailRow({ note: "Đủ giờ duyệt", extra: 0, dayExcess: 0, monthExcess: 5 }))).toBe("warn");
    expect(detailFlag(detailRow({ note: "Đủ giờ duyệt", extra: 0, dayExcess: 0, yearExcess: 5 }))).toBe("warn");
  });

  it("marks people without pay and people close to a cap, with a note in words", () => {
    const calm = { minutes: 60, taxable: 0 };
    expect(summaryFlag(summaryRow(calm), 40)).toBe("");
    expect(summaryNote(summaryRow(calm), 40)).toBe("");
    expect(summaryFlag(summaryRow({ ...calm, hourly: 0 }), 40)).toBe("bad");
    expect(summaryNote(summaryRow({ ...calm, hourly: 0 }), 40)).toBe("Chưa có lương nên chưa tính được tiền");
    expect(summaryFlag(summaryRow({ minutes: 2000, taxable: 0 }), 40)).toBe("warn");
    expect(summaryNote(summaryRow({ minutes: 2000, taxable: 0 }), 40)).toBe("Gần mốc OT tháng");
    expect(summaryNote(summaryRow({ minutes: 2400, taxable: 0 }), 40)).toBe("Đã chạm mốc OT tháng");
    expect(summaryFlag(summaryRow({ ...calm, taxable: 30 }), 40)).toBe("warn");
    expect(summaryNote(summaryRow({ ...calm, taxable: 30 }), 40)).toBe("Có giờ chịu thuế");
  });
});
