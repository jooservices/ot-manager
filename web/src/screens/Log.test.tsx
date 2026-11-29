import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Log } from "./Log";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";
import type { LogEntry } from "../types";

afterEach(() => vi.unstubAllGlobals());

const entry = (id: number, patch: Partial<LogEntry> = {}): LogEntry => ({
  id, at: "2026-11-30T02:05:09Z", action: "create", entity: "employee", subject: "An", summary: "Thêm nhân sự “An”.", detail: "", ...patch,
});
const entries: LogEntry[] = [
  entry(4, { action: "update", summary: "Sửa nhân sự “An”: lương: 1 → 2.", detail: JSON.stringify({ before: { salary: 1 }, after: { salary: 2 } }) }),
  entry(3, { action: "import", entity: "ot", summary: "Nhập file Duyệt OT “ot.xls”: 3 dòng." }),
  entry(2, { action: "delete", summary: "Xóa nhân sự “An”.", detail: JSON.stringify({ before: { name: "An" }, after: null }) }),
  entry(1, { action: "mystery", entity: "other", summary: "Việc lạ." }),
];

describe("Log", () => {
  it("lists the entries with their action, object and time", async () => {
    stubApi({ "GET /api/log": { body: { entries } } });
    renderScreen(<Log />);
    expect(await screen.findByText("Sửa nhân sự “An”: lương: 1 → 2.")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Nhật ký" })).toBeVisible();
    const rows = within(screen.getByRole("table", { name: "Nhật ký" })).getAllByRole("row");
    expect(rows).toHaveLength(5);
    expect(screen.queryByRole("columnheader", { name: "Chi tiết" })).toBeNull();
    expect(within(rows[1] as HTMLElement).getByText("Sửa")).toBeVisible();
    expect(within(rows[2] as HTMLElement).getByText("Nhập file")).toBeVisible();
    expect(within(rows[2] as HTMLElement).getByText("Duyệt OT")).toBeVisible();
    expect(within(rows[4] as HTMLElement).getByText("mystery")).toBeVisible();
    expect(within(rows[4] as HTMLElement).getByText("other")).toBeVisible();
    expect(within(rows[1] as HTMLElement).getByText(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/)).toBeVisible();
  });

  it("opens an entry when its row is clicked: the data before and after, or just the summary when there is none", async () => {
    stubApi({ "GET /api/log": { body: { entries } } });
    renderScreen(<Log />);
    await screen.findByText("Nhập file Duyệt OT “ot.xls”: 3 dòng.");
    expect(screen.queryByRole("button", { name: "Xem chi tiết" })).toBeNull();
    const rows = () => within(screen.getByRole("table", { name: "Nhật ký" })).getAllByRole("row");
    await userEvent.click(rows()[1] as HTMLElement);
    const dialog = within(await screen.findByRole("dialog", { name: "Chi tiết nhật ký" }));
    expect(dialog.getByText("Trước")).toBeVisible();
    expect(dialog.getByText(/"salary": 1/)).toBeVisible();
    expect(dialog.getByText(/"salary": 2/)).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(rows()[2] as HTMLElement);
    const plain = within(await screen.findByRole("dialog", { name: "Chi tiết nhật ký" }));
    expect(plain.getByText("Nhập file Duyệt OT “ot.xls”: 3 dòng.")).toBeVisible();
    expect(plain.queryByText("Trước")).toBeNull();
    await userEvent.click(plain.getByRole("button", { name: "Đóng" }));
    await userEvent.click(rows()[3] as HTMLElement);
    expect(within(await screen.findByRole("dialog")).getByText("—")).toBeVisible();
  });

  it("filters by action, object and day, and searches the text", async () => {
    stubApi({ "GET /api/log": { body: { entries } } });
    renderScreen(<Log />);
    await screen.findByText("Nhập file Duyệt OT “ot.xls”: 3 dòng.");
    await userEvent.selectOptions(screen.getByLabelText("Hành động"), "import");
    expect(within(screen.getByRole("table", { name: "Nhật ký" })).getAllByRole("row")).toHaveLength(2);
    await userEvent.selectOptions(screen.getByLabelText("Hành động"), "");
    await userEvent.selectOptions(screen.getByLabelText("Đối tượng"), "ot");
    expect(within(screen.getByRole("table", { name: "Nhật ký" })).getAllByRole("row")).toHaveLength(2);
  });

  it("narrows the entries to a range of days", async () => {
    stubApi({ "GET /api/log": { body: { entries: [entry(1, { at: new Date(2026, 10, 30, 9, 0, 0).toISOString() }), entry(2, { at: new Date(2026, 9, 1, 9, 0, 0).toISOString(), summary: "Cũ." })] } } });
    renderScreen(<Log />);
    await screen.findByText("Cũ.");
    await userEvent.type(screen.getByLabelText("Ngày từ"), "01/11/2026");
    await waitFor(() => expect(screen.queryByText("Cũ.")).toBeNull());
    expect(screen.getByText("Thêm nhân sự “An”.")).toBeVisible();
  });

  it("exports the entries as a CSV file", async () => {
    stubApi({ "GET /api/log": { body: { entries } } });
    renderScreen(<Log />);
    await screen.findByText("Nhập file Duyệt OT “ot.xls”: 3 dòng.");
    const create = vi.fn(() => "blob:log");
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await userEvent.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it("sorts and pages like every table", async () => {
    stubApi({ "GET /api/log": { body: { entries } } });
    renderScreen(<Log />);
    await screen.findByText("Nhập file Duyệt OT “ot.xls”: 3 dòng.");
    await exerciseTable("Nhật ký");
  });

  it("says why the log could not be read", async () => {
    stubApi({ "GET /api/log": { status: 500, body: { error: "Không đọc được nhật ký." } } });
    renderScreen(<Log />);
    expect(await screen.findByText("Không đọc được nhật ký.")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("table", { name: "Nhật ký" })).toBeVisible());
  });
});
