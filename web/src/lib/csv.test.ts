import { describe, expect, it, vi } from "vitest";
import { csvOf, saveText } from "./csv";

describe("csv", () => {
  it("quotes what needs it and starts with a byte-order mark", () => {
    expect(csvOf([["a", "b,c"], ['d"e', "f\ng"]])).toBe('﻿a,"b,c"\r\n"d""e","f\ng"\r\n');
  });

  it("offers the text as a file to save", () => {
    const create = vi.fn(() => "blob:x");
    const revoke = vi.fn();
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    saveText("a.csv", "x");
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    expect(revoke).toHaveBeenCalledWith("blob:x");
    click.mockRestore();
    vi.unstubAllGlobals();
  });
});
