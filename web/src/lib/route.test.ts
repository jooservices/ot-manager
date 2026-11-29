import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MONTH_VIEWS, VIEWS, go, hashOf, parseHash, useLocation } from "./route";

afterEach(() => {
  window.location.hash = "";
});

describe("parseHash", () => {
  it("reads a view and its parameters", () => {
    expect(parseHash("#tinh-ot-chi-tiet?kq=nomatch&emp=3")).toEqual({ view: "tinh-ot-chi-tiet", params: { kq: "nomatch", emp: "3" } });
  });
  it("falls back to the first view", () => {
    expect(parseHash("")).toEqual({ view: "duyet-ot", params: {} });
    expect(parseHash("#nowhere")).toEqual({ view: "duyet-ot", params: {} });
  });
});

describe("hashOf", () => {
  it("builds the address with and without parameters", () => {
    expect(hashOf("nhan-su")).toBe("#nhan-su");
    expect(hashOf("nhan-su", { salary: "none" })).toBe("#nhan-su?salary=none");
  });
  it("knows which views depend on the month", () => {
    expect(MONTH_VIEWS.every((v) => VIEWS.includes(v))).toBe(true);
    expect(MONTH_VIEWS).not.toContain("nhan-su");
  });
});

describe("useLocation", () => {
  it("follows the address bar", () => {
    const { result } = renderHook(() => useLocation());
    expect(result.current.view).toBe("duyet-ot");
    act(() => go("phong-ban", { a: "1" }));
    // the hashchange event is asynchronous in jsdom
    return new Promise<void>((resolve) =>
      setTimeout(() => {
        expect(result.current).toEqual({ view: "phong-ban", params: { a: "1" } });
        resolve();
      }, 20),
    );
  });
});
