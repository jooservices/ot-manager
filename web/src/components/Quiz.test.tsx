import { act, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Quiz, nextDelay } from "./Quiz";
import { boot } from "../test/fixtures";
import { renderScreen, stubApi } from "../test/helpers";

const q = (id: number, text: string, options: string[]) => ({ id, text, options });

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  sessionStorage.setItem("ot-manager:quiz-minutes", "1");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  sessionStorage.removeItem("ot-manager:quiz-minutes");
});

const later = (minutes: number) => act(async () => { await vi.advanceTimersByTimeAsync(minutes * 60_000); });
/** Shows the application and lets the page learn that questions are wanted, which starts the wait. */
const app = async () => {
  renderScreen(<Quiz><p>nội dung</p></Quiz>, false);
  await act(async () => { await vi.advanceTimersByTimeAsync(50); });
};

describe("Quiz", () => {
  it("works out a wait of about the interval, a fifth either way", () => {
    expect(nextDelay(15, 0)).toBe(720_000);
    expect(nextDelay(15, 0.5)).toBe(900_000);
    expect(nextDelay(15, 1)).toBe(1_080_000);
  });

  it("leaves the screen alone until the time comes", async () => {
    stubApi({ "GET /api/quiz": { body: q(1, "NQC là gì ?", ["a", "b"]) } });
    await app();
    expect(screen.getByText("nội dung")).toBeVisible();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks a question, keeps the screen behind it, and goes on only after the right answer", async () => {
    let drawn = 0;
    const api = stubApi({
      "GET /api/quiz": () => ({ body: drawn++ === 0 ? q(1, "NQC là gì ?", ["Nam Quốc Cang", "Nhà quảng cáo"]) : q(2, "HTNT là gì", ["Hình tượng nghệ thuật", "Hủ tiếu Nguyễn Trải"]) }),
      "POST /api/quiz": (b) => ({ body: { correct: (b as { choice: string }).choice === "Hủ tiếu Nguyễn Trải" || (b as { choice: string }).choice === "Nam Quốc Cang" && false } }),
    });
    await app();
    await later(2);
    expect(await screen.findByRole("dialog", { name: "NQC là gì ?" })).toBeVisible();
    expect(screen.getByText("nội dung")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Nam Quốc Cang" }));
    expect(await screen.findByText("Sai rồi. Chọn lại nè.")).toBeVisible();
    expect(await screen.findByRole("dialog", { name: "HTNT là gì" })).toBeVisible();
    expect(api.calls).toContain("GET /api/quiz?not=1");
    await userEvent.click(screen.getByRole("button", { name: "Hủ tiếu Nguyễn Trải" }));
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await later(2);
    expect(drawn).toBeGreaterThanOrEqual(3);
  });

  it("asks nothing when the questions are switched off", async () => {
    const api = stubApi({ "GET /api/bootstrap": { body: boot({ quiz: false }) }, "GET /api/quiz": { body: q(1, "Câu", ["a"]) } });
    await app();
    await later(30);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(api.calls).not.toContain("GET /api/quiz?not=0");
  });

  it("asks again later when no question is kept or they cannot be read", async () => {
    let calls = 0;
    stubApi({ "GET /api/quiz": () => (++calls === 1 ? {} : calls === 2 ? { status: 500, body: { error: "x" } } : { body: q(1, "Câu", ["a"]) }) });
    await app();
    await later(2);
    await later(2);
    await later(2);
    expect(await screen.findByRole("dialog", { name: "Câu" })).toBeVisible();
  });

  it("counts an answer that could not be checked as wrong and keeps the question when another cannot be drawn", async () => {
    let drawn = 0;
    stubApi({
      "GET /api/quiz": () => (drawn++ === 0 ? { body: q(1, "Câu", ["a", "b"]) } : { status: 500, body: { error: "x" } }),
      "POST /api/quiz": { status: 500, body: { error: "x" } },
    });
    await app();
    await later(2);
    await userEvent.click(await screen.findByRole("button", { name: "a" }));
    expect(await screen.findByText("Sai rồi. Chọn lại nè.")).toBeVisible();
    expect(screen.getByRole("dialog", { name: "Câu" })).toBeVisible();
  });

  it("uses 15 minutes when this tab was not told otherwise, even when the storage cannot be read", async () => {
    sessionStorage.removeItem("ot-manager:quiz-minutes");
    stubApi({ "GET /api/quiz": { body: q(1, "Câu", ["a"]) } });
    await app();
    await later(10);
    expect(screen.queryByRole("dialog")).toBeNull();
    await later(9);
    expect(await screen.findByRole("dialog", { name: "Câu" })).toBeVisible();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    await app();
    vi.restoreAllMocks();
  });
});
