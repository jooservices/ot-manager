import * as XLSX from "xlsx";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BCC_COLUMNS, OT_COLUMNS } from "../test/fixtures";
import { downloadHolidayTemplate, downloadTemplate, holidayTemplateRows, templateRows } from "./templates";

afterEach(() => vi.unstubAllGlobals());

describe("templateRows", () => {
  it("starts with the exact heading and gives two example rows of the OT list", () => {
    const rows = templateRows("ot", OT_COLUMNS);
    expect(rows[0]).toEqual(OT_COLUMNS);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveLength(OT_COLUMNS.length);
    expect(rows[1]?.[1]).toBe("NGUYỄN VĂN A");
  });

  it("gives attendance a group heading and two days of one person", () => {
    const rows = templateRows("bcc", BCC_COLUMNS);
    expect(rows).toHaveLength(4);
    expect(rows[1]?.[0]).toBe("BẢO TRÌ (Tổng số records: 2)");
    expect(rows[2]?.[0]).toBe("NV001");
    expect(rows[2]).toHaveLength(BCC_COLUMNS.length);
  });

  it("gives the holidays a date and a name", () => {
    expect(holidayTemplateRows()[0]).toEqual(["Ngày", "Tên ngày lễ"]);
  });
});

describe("the downloads", () => {
  const spy = () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", { createObjectURL: (b: Blob) => (blobs.push(b), "blob:t"), revokeObjectURL: vi.fn() });
    const names: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    return { blobs, names, restore: () => click.mockRestore() };
  };

  it("saves a workbook the app can read back, with dates formatted as dates", async () => {
    const s = spy();
    downloadTemplate("ot", OT_COLUMNS);
    downloadTemplate("bcc", BCC_COLUMNS);
    downloadHolidayTemplate();
    expect(s.names).toEqual(["mau-duyet-ot.xlsx", "mau-cham-cong.xlsx", "mau-ngay-le.xlsx"]);
    const book = XLSX.read(await s.blobs[0]?.arrayBuffer(), { type: "array", cellNF: true });
    const sheet = book.Sheets[book.SheetNames[0] as string] as XLSX.WorkSheet;
    expect(sheet.E2?.z).toBe("dd/mm/yyyy");
    expect(sheet.F2?.z).toBe("hh:mm");
    s.restore();
  });
});
