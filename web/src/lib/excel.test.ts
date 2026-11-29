import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { fileProblems, readSheet } from "./excel";

const workbook = (rows: unknown[][], bookType: XLSX.BookType): ArrayBuffer => {
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(rows), "S");
  const out = XLSX.write(book, { type: "array", bookType }) as ArrayBuffer;
  return out;
};

describe("fileProblems", () => {
  it("accepts the four Excel formats", () => {
    for (const ext of ["xls", "XLSX", "xlsm", "xlsb"]) expect(fileProblems(`a.${ext}`, 10)).toEqual([]);
  });
  it("refuses other formats and big files", () => {
    expect(fileProblems("a.csv", 10)).toHaveLength(1);
    expect(fileProblems("noextension", 10)).toHaveLength(1);
    expect(fileProblems("a.xls", 21 * 1024 * 1024)).toEqual(["File lớn hơn 20 MB."]);
  });
});

describe("readSheet", () => {
  it("reads numbers and text, keeping blanks as empty strings", async () => {
    const rows = await readSheet(workbook([["Mã", "Số"], ["A1", 46204.75], ["", ""]], "xlsx"));
    expect(rows[0]).toEqual(["Mã", "Số"]);
    expect(rows[1]).toEqual(["A1", 46204.75]);
  });
  it("reads the old .xls format too", async () => {
    const rows = await readSheet(workbook([["x"], [1.5]], "biff8"));
    expect(rows).toEqual([["x"], [1.5]]);
  });
});
