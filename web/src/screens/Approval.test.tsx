import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Calculation } from "./Calculation";
import { detailRow, report, summaryRow } from "../test/fixtures";
import { renderScreen, stubApi } from "../test/helpers";
import { detailFlag } from "../lib/ot";

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const part = { start: "21:00", end: "03:00", minutes: 360 };
const partial = (patch = {}) => detailRow({ index: 0, rowId: 11, noClock: true, unclocked: [part], unclockedMinutes: 360, unclockedMoney: 540_000, note: "OT không chấm công: chờ duyệt", ...patch });
const whole = (patch = {}) => detailRow({ index: 1, rowId: 12, minutes: 0, money: 0, taxMoney: 0, taxable: 0, dayExcess: 0, noClock: true, unclockedAll: true, unclocked: [{ start: "18:00", end: "21:00", minutes: 180 }], unclockedMinutes: 180, unclockedMoney: 270_000, presentFrom: "", presentTo: "", extra: 0, note: "OT không chấm công: chờ duyệt", ...patch });

const open = async (details = [partial(), whole()], routes = {}) => {
  const api = stubApi({ "GET /api/calculation": { body: report({ details }) }, "POST /api/approvals": {}, ...routes });
  renderScreen(<Calculation tab="tinh-ot-chi-tiet" initial={{}} />);
  await screen.findByRole("table", { name: "Chi tiết từng lần OT" });
  return api;
};

describe("overtime without clocking", () => {
  it("shows the part with no attendance under its registration, not counted until it is ticked", async () => {
    await open();
    expect(screen.getByText("21:00–03:00 · 6,00 giờ · 540.000 đ")).toBeVisible();
    expect(screen.getByText("chưa tính; chỉ để xem")).toBeVisible();
    expect(screen.getByText("Có phần chờ duyệt")).toBeVisible();
  });

  it("puts the box on the registration itself when none of it was clocked", async () => {
    await open();
    expect(screen.getByRole("checkbox", { name: /Duyệt OT không chấm công: Đặng Thu Hoa, 2026-08-03, 18:00–21:00/ })).not.toBeChecked();
  });

  it("approves from the part under the row, says so and can undo it", async () => {
    const api = await open();
    await userEvent.click(screen.getByRole("checkbox", { name: /21:00–03:00/ }));
    await waitFor(() => expect(api.calls).toContain("POST /api/approvals"));
    expect(api.bodies[api.calls.indexOf("POST /api/approvals")]).toEqual({ rowId: 11, approved: true });
    expect(await screen.findByText("Đã duyệt OT không chấm công của Đặng Thu Hoa.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    await waitFor(() => expect(api.bodies.filter((b) => (b as { approved?: boolean })?.approved === false)).toHaveLength(1));
  });

  it("withdraws an approval by unticking, and shows what was approved", async () => {
    const api = await open([partial({ unclockedPaid: true, minutes: 540, note: "Gồm phần không chấm công đã duyệt" }), whole({ unclockedPaid: true, minutes: 180, note: "Gồm phần không chấm công đã duyệt" })]);
    expect(screen.getByText("đã tính vào dòng trên")).toBeVisible();
    expect(screen.getByText("Đã duyệt phần thêm")).toBeVisible();
    const box = screen.getByRole("checkbox", { name: /21:00–03:00/ });
    expect(box).toBeChecked();
    await userEvent.click(box);
    await waitFor(() => expect(api.bodies.some((b) => (b as { approved?: boolean })?.approved === false)).toBe(true));
    expect(await screen.findByText("Đã bỏ duyệt OT không chấm công của Đặng Thu Hoa.")).toBeVisible();
  });

  it("highlights an approved registration and does not call it a problem", async () => {
    await open([partial({ unclockedPaid: true, minutes: 540, dayExcess: 0, taxable: 0, extra: 0, note: "Gồm phần không chấm công đã duyệt" })]);
    const row = within(screen.getByRole("table", { name: "Chi tiết từng lần OT" })).getAllByRole("row")[1] as HTMLElement;
    expect(row).toHaveClass("approved");
    expect(row).not.toHaveClass("flag-warn");
    expect(detailFlag(partial({ unclockedPaid: true, minutes: 540, dayExcess: 0, taxable: 0, extra: 0, note: "Gồm phần không chấm công đã duyệt" }))).toBe("");
  });

  it("says when an approval no longer fits the part", async () => {
    await open([partial({ unclockedStale: true })]);
    expect(screen.getByText("đã duyệt trước đây nhưng giờ đã đổi, cần duyệt lại")).toBeVisible();
  });

  it("shows the server's message when saving fails", async () => {
    await open(undefined, { "POST /api/approvals": { status: 400, body: { error: "Đơn này không có phần nào thiếu chấm công để duyệt." } } });
    await userEvent.click(screen.getByRole("checkbox", { name: /21:00–03:00/ }));
    expect(await screen.findByText("Đơn này không có phần nào thiếu chấm công để duyệt.")).toBeVisible();
  });

  it("shows what waits in the summary of the person", async () => {
    stubApi({ "GET /api/calculation": { body: report({ summary: [summaryRow({ pendingMinutes: 360, pendingMoney: 540_000 })] }) } });
    renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
    expect(await screen.findByText("6,00 giờ · 540.000 đ")).toBeVisible();
  });

  it("can be sorted by the column of registrations without clocking", async () => {
    await open([partial(), whole({ unclockedPaid: true }), detailRow({ index: 2 })]);
    await userEvent.click(within(screen.getByRole("table", { name: "Chi tiết từng lần OT" })).getByRole("button", { name: /Không chấm công/ }));
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });
});
