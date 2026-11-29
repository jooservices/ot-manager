import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../lib/api";
import { AppProvider, effectiveMonth, useApp } from "./AppState";
import type { Bootstrap, Report } from "../types";

const boot = { months: [202607, 202608], departments: [], employees: [], holidays: [], files: {}, columns: {}, rules: {}, version: "t" } as unknown as Bootstrap;
const report = (month: number) => ({ month, months: boot.months, summary: [], details: [], unregistered: [] }) as unknown as Report;

const wrapper = ({ children }: { children: ReactNode }) => <AppProvider>{children}</AppProvider>;

const respond = (routes: Record<string, () => unknown>) =>
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      const path = Object.keys(routes).find((k) => url.startsWith(k));
      if (!path) return Promise.reject(new TypeError("offline"));
      const body = routes[path]?.();
      if (body instanceof Error) return Promise.resolve(new Response(JSON.stringify({ error: body.message }), { status: 500 }));
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    }),
  );

afterEach(() => vi.unstubAllGlobals());

describe("effectiveMonth", () => {
  it("keeps a month the data has and otherwise takes the latest", () => {
    expect(effectiveMonth(202607, [202607, 202608])).toBe(202607);
    expect(effectiveMonth(0, [202607, 202608])).toBe(202608);
    expect(effectiveMonth(0, [])).toBe(0);
  });
});

describe("useApp", () => {
  it("needs the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => renderHook(() => useApp())).toThrow("useApp needs an AppProvider");
    spy.mockRestore();
  });
});

describe("AppProvider", () => {
  it("loads the data and the calculation of the latest month", async () => {
    respond({ "/api/bootstrap": () => boot, "/api/calculation": () => report(202608) });
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.report?.month).toBe(202608));
    expect(result.current.month).toBe(202608);
    expect(result.current.loadError).toBe("");
  });

  it("recalculates when the month changes", async () => {
    respond({ "/api/bootstrap": () => boot, "/api/calculation?month=202608": () => report(202608), "/api/calculation?month=202607": () => report(202607) });
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.report?.month).toBe(202608));
    act(() => result.current.setMonth(202607));
    await waitFor(() => expect(result.current.report?.month).toBe(202607));
  });

  it("reloads on request", async () => {
    let n = 0;
    respond({ "/api/bootstrap": () => ({ ...boot, version: `v${++n}` }), "/api/calculation": () => report(202608) });
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.boot?.version).toBe("v1"));
    await act(() => result.current.reload());
    await waitFor(() => expect(result.current.boot?.version).toBe("v2"));
  });

  it("shows why loading failed", async () => {
    respond({ "/api/bootstrap": () => new ApiError("Hỏng rồi", 500) });
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.loadError).toBe("Hỏng rồi"));
    expect(result.current.boot).toBeNull();
  });

  it("shows why the calculation failed", async () => {
    respond({ "/api/bootstrap": () => boot, "/api/calculation": () => new Error("Không tính được") });
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.loadError).toBe("Không tính được"));
  });

  it("explains an unknown failure with its text", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue("plain text"));
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.loadError).not.toBe(""));
  });

  it("runs an action behind the waiting layer and returns its error", async () => {
    respond({ "/api/bootstrap": () => boot, "/api/calculation": () => report(202608) });
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.boot).not.toBeNull());
    let seen = "";
    let outcome = "x";
    await act(async () => {
      outcome = await result.current.run("Đang chạy", async () => { seen = "ok"; });
    });
    expect(outcome).toBe("");
    expect(seen).toBe("ok");
    expect(result.current.busy).toBe("");
    await act(async () => {
      outcome = await result.current.run("Đang chạy", async () => { throw new Error("không được"); });
    });
    expect(outcome).toBe("không được");
    await act(async () => {
      outcome = await result.current.run("Đang chạy", async () => { throw "chuỗi"; });
    });
    expect(outcome).toBe("chuỗi");
  });

  it("ignores answers that arrive after the screen is gone", async () => {
    let release: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { release = resolve; })));
    const first = renderHook(() => useApp(), { wrapper });
    first.unmount();
    release(new Response(JSON.stringify(boot), { status: 200 }));
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));
    const second = renderHook(() => useApp(), { wrapper });
    second.unmount();
    await new Promise((r) => setTimeout(r, 20));
    expect(first.result.current.boot).toBeNull();
  });

  it("ignores a calculation that arrives after the month changed screen", async () => {
    let release: (r: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.startsWith("/api/bootstrap")
      ? Promise.resolve(new Response(JSON.stringify(boot), { status: 200 }))
      : new Promise<Response>((resolve) => { release = resolve; }))));
    const view = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(view.result.current.boot).not.toBeNull());
    view.unmount();
    release(new Response(JSON.stringify(report(202608)), { status: 200 }));
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.startsWith("/api/bootstrap")
      ? Promise.resolve(new Response(JSON.stringify(boot), { status: 200 }))
      : Promise.reject(new TypeError("offline")))));
    const again = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(again.result.current.boot).not.toBeNull());
    again.unmount();
    await new Promise((r) => setTimeout(r, 20));
    expect(view.result.current.report).toBeNull();
  });

  it("shows and clears a toast", async () => {
    respond({ "/api/bootstrap": () => boot, "/api/calculation": () => report(202608) });
    const { result } = renderHook(() => useApp(), { wrapper });
    await waitFor(() => expect(result.current.boot).not.toBeNull());
    act(() => result.current.say("Xong"));
    expect(result.current.toast).toBe("Xong");
    act(() => result.current.clearToast());
    expect(result.current.toast).toBe("");
  });
});
