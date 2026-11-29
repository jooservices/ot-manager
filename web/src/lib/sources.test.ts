import { describe, expect, it } from "vitest";
import { sourceUrl } from "./sources";

describe("sourceUrl", () => {
  it("gives the address of the sources the default holidays name", () => {
    expect(sourceUrl("Điều 112 BLLĐ 2019")).toMatch(/^https:\/\/caselaw\.vn\//);
    expect(sourceUrl("NQ 28/2026/QH16")).toMatch(/^https:\/\/thuvienphapluat\.vn\//);
  });

  it("gives nothing for a holiday added by hand or an unknown source", () => {
    expect(sourceUrl("")).toBe("");
    expect(sourceUrl("Thêm tay")).toBe("");
  });
});
