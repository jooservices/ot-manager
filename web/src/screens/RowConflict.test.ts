import { describe, expect, it } from "vitest";
import { OT_COLUMNS } from "../test/fixtures";
import { differences } from "./RowConflict";

describe("differences", () => {
  it("lists only the columns that differ, and treats a missing cell like an empty one", () => {
    const current = [1, "An", "Đã duyệt", "BẢO TRÌ", 46235, 0.75, 0.875];
    const offered = [1, "An", "Đã duyệt", "BẢO TRÌ", 46235, 0.75, 0.9, 120, null];
    expect(differences("ot", OT_COLUMNS, current, offered)).toEqual([
      { column: "Kết thúc", current: "21:00", offered: "21:36" },
      { column: "Số phút đăng ký", current: "—", offered: "120" },
    ]);
  });

  it("gives nothing when the rows are the same", () => {
    expect(differences("ot", OT_COLUMNS, [1, "An"], [1, "An", null])).toEqual([]);
  });
});
