import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppProvider, useApp } from "./AppState";
import { useDeletion } from "./useDeletion";
import { boot as bootFixture } from "../test/fixtures";

const wrapper = ({ children }: { children: ReactNode }) => <AppProvider>{children}</AppProvider>;

const online = () => vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(JSON.stringify(bootFixture()), { status: 200 }))));

afterEach(() => vi.unstubAllGlobals());

const setup = (remove: (n: number) => Promise<unknown>, deletable?: (n: number) => boolean) =>
  renderHook(() => ({ d: useDeletion<number>({ noun: "mục", nameOf: (n) => `#${n}`, remove, deletable }), app: useApp() }), { wrapper });

const run = async (r: ReturnType<typeof setup>, rows: number[]) => {
  act(() => r.result.current.d.ask(rows));
  await act(async () => { await r.result.current.d.confirm(); });
};

describe("useDeletion", () => {
  it("deletes what the user asked for and says what it deleted", async () => {
    online();
    const r = setup(() => Promise.resolve());
    await run(r, [1]);
    await waitFor(() => expect(r.result.current.app.toast).toBe("Đã xóa #1."));
    await run(r, [1, 2]);
    await waitFor(() => expect(r.result.current.app.toast).toBe("Đã xóa 2 mục."));
  });

  it("counts what could not be deleted, and gives the reason when nothing could", async () => {
    online();
    const r = setup((n) => (n === 2 ? Promise.reject(new Error("Đang được dùng.")) : Promise.resolve()));
    await run(r, [1, 2]);
    await waitFor(() => expect(r.result.current.app.toast).toBe("Đã xóa 1 mục, 1 không xóa được."));
    await run(r, [2]);
    await waitFor(() => expect(r.result.current.app.toast).toBe("Đang được dùng."));
  });

  it("skips rows that cannot be deleted without asking the server", async () => {
    online();
    const remove = vi.fn(() => Promise.resolve());
    const r = setup(remove, (n) => n > 1);
    await run(r, [1, 2]);
    expect(remove).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(r.result.current.app.toast).toBe("Đã xóa 1 mục, 1 không xóa được."));
  });

  it("lets the user cancel a question", () => {
    online();
    const r = setup(() => Promise.resolve());
    act(() => r.result.current.d.ask([1]));
    expect(r.result.current.d.pending).toEqual([1]);
    act(() => r.result.current.d.cancel());
    expect(r.result.current.d.pending).toBeNull();
  });

  it("does nothing when confirmed without a question", async () => {
    online();
    const r = setup(() => Promise.resolve());
    await act(async () => { await r.result.current.d.confirm(); });
    await waitFor(() => expect(r.result.current.app.toast).toMatch(/Đã xóa/));
  });
});
