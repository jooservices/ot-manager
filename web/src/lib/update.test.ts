import { afterEach, describe, expect, it, vi } from "vitest";
import { waitForVersion } from "./update";

afterEach(() => vi.unstubAllGlobals());

const answers = (...list: (string | null)[]) => {
  const queue = [...list];
  vi.stubGlobal("fetch", vi.fn(async () => {
    const next = queue.shift() ?? null;
    if (next === null) throw new Error("down");
    return new Response(JSON.stringify({ status: "ok", version: next }), { status: 200 });
  }));
};

describe("waitForVersion", () => {
  it("waits through the restart until the new version answers", async () => {
    answers("v0.1.0", null, "v0.2.0");
    expect(await waitForVersion("v0.2.0", 5, 1)).toBe(true);
  });
  it("gives up when the version never comes", async () => {
    answers("v0.1.0", "v0.1.0");
    expect(await waitForVersion("v0.2.0", 2, 1)).toBe(false);
  });
});
