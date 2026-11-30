import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Data } from "./Data";
import { renderScreen, stubApi } from "../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const open = async (state = { empty: false, pristine: false }, routes = {}) => {
  const api = stubApi({ "GET /api/state": { body: state }, ...routes });
  renderScreen(<Data />);
  await screen.findByRole("heading", { name: "Dữ liệu" });
  return api;
};

describe("Data", () => {
  it("has a button for each piece of sample data", async () => {
    const api = await open(undefined, { "POST /api/seed/ot": {}, "POST /api/seed/bcc": {}, "POST /api/seed/employees": {}, "POST /api/seed/departments": {} });
    for (const [name, part] of [["Duyệt OT", "ot"], ["Chấm công", "bcc"], ["Nhân sự", "employees"], ["Phòng ban", "departments"]]) {
      await userEvent.click(screen.getByRole("button", { name: `Nạp ${name} mẫu` }));
      await waitFor(() => expect(api.calls).toContain(`POST /api/seed/${part}`));
      expect(await screen.findByText(`Đã nạp ${name} mẫu.`)).toBeVisible();
    }
  });

  it("switches the periodic question off and on from a faint setting, and says when saving fails", async () => {
    const api = await open(undefined, { "PUT /api/quiz/enabled": {} });
    const box = screen.getByRole("checkbox", { name: /hỏi vui mỗi 15 phút/ });
    expect(box).toBeChecked();
    await userEvent.click(box);
    await waitFor(() => expect(api.bodies).toContainEqual({ enabled: false }));
    vi.unstubAllGlobals();
    stubApi({ "GET /api/state": { body: { empty: false, pristine: false } }, "PUT /api/quiz/enabled": { status: 500, body: { error: "Không lưu được." } } });
    await userEvent.click(screen.getByRole("checkbox", { name: /hỏi vui mỗi 15 phút/ }));
    expect(await screen.findByText("Không lưu được.")).toBeVisible();
  });

  it("says why a piece of sample data could not be added", async () => {
    await open(undefined, { "POST /api/seed/employees": { status: 400, body: { error: "Hãy nạp phòng ban mẫu trước khi nạp nhân sự mẫu." } } });
    await userEvent.click(screen.getByRole("button", { name: "Nạp Nhân sự mẫu" }));
    expect(await screen.findByText("Hãy nạp phòng ban mẫu trước khi nạp nhân sự mẫu.")).toBeVisible();
  });

  it("cannot reset when there is nothing", async () => {
    await open({ empty: true, pristine: false });
    expect(screen.getByRole("button", { name: "Đặt lại dữ liệu" })).toBeDisabled();
  });

  it("is disabled until the state is known", async () => {
    stubApi({ "GET /api/state": { status: 500, body: { error: "x" } } });
    renderScreen(<Data />);
    await screen.findByRole("heading", { name: "Dữ liệu" });
    expect(screen.getByRole("button", { name: "Đặt lại dữ liệu" })).toBeDisabled();
  });

  it("resets at once when nothing changed since the sample was added", async () => {
    const api = await open({ empty: false, pristine: true }, { "POST /api/reset": {} });
    await userEvent.click(screen.getByRole("button", { name: "Đặt lại dữ liệu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/reset"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByText("Đã đặt lại dữ liệu về ban đầu.")).toBeVisible();
  });

  it("asks first when the user changed something", async () => {
    const api = await open({ empty: false, pristine: false }, { "POST /api/reset": {} });
    expect(await screen.findByText(/Bạn đã có thay đổi, nên sẽ được hỏi lại/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Đặt lại dữ liệu" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/Bạn đã có thay đổi so với dữ liệu mẫu/)).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Hủy" }));
    expect(api.calls).not.toContain("POST /api/reset");
    await userEvent.click(screen.getByRole("button", { name: "Đặt lại dữ liệu" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Đặt lại" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/reset"));
  });

  it("falls back to the state it already knew when it cannot be read at the click", async () => {
    let reads = 0;
    const api = stubApi({ "GET /api/state": () => (++reads === 1 ? { body: { empty: false, pristine: true } } : { status: 500, body: { error: "x" } }), "POST /api/reset": {} });
    renderScreen(<Data />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Đặt lại dữ liệu" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Đặt lại dữ liệu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/reset"));
  });

  it("does not hint at a confirmation for a pristine state", async () => {
    await open({ empty: false, pristine: true });
    expect(screen.queryByText(/sẽ được hỏi lại/)).toBeNull();
  });

  it("says when the reset failed", async () => {
    await open({ empty: false, pristine: true }, { "POST /api/reset": { status: 500, body: { error: "Không đặt lại được" } } });
    await userEvent.click(screen.getByRole("button", { name: "Đặt lại dữ liệu" }));
    expect(await screen.findByText("Không đặt lại được")).toBeVisible();
  });

  it("links to the backup download and restores a backup file", async () => {
    const api = await open(undefined, { "POST /api/restore": {} });
    expect(screen.getByRole("link", { name: "Sao lưu dữ liệu" })).toHaveAttribute("href", "/api/backup");
    await userEvent.click(screen.getByRole("button", { name: "Khôi phục từ file sao lưu" }));
    const file = new File([new Uint8Array(8)], "sao-luu.db");
    Object.defineProperty(file, "arrayBuffer", { value: () => Promise.resolve(new ArrayBuffer(8)) });
    await userEvent.upload(screen.getByLabelText("Chọn file sao lưu"), file);
    await waitFor(() => expect(api.calls).toContain("POST /api/restore"));
    expect(await screen.findByText("Đã khôi phục dữ liệu từ file sao lưu.")).toBeVisible();
  });

  it("ignores an empty choice and shows why a backup is refused", async () => {
    await open(undefined, { "POST /api/restore": { status: 400, body: { error: "File sao lưu không hợp lệ." } } });
    const input = screen.getByLabelText("Chọn file sao lưu");
    fireEvent.change(input, { target: { files: [] } });
    const file = new File(["x"], "xau.db");
    Object.defineProperty(file, "arrayBuffer", { value: () => Promise.resolve(new ArrayBuffer(1)) });
    await userEvent.upload(input, file);
    expect(await screen.findByText("File sao lưu không hợp lệ.")).toBeVisible();
  });

  it("stops the application after confirming", async () => {
    const api = await open(undefined, { "POST /api/shutdown": {} });
    await userEvent.click(screen.getByRole("button", { name: "Thoát ứng dụng" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Hủy" }));
    expect(api.calls).not.toContain("POST /api/shutdown");
    await userEvent.click(screen.getByRole("button", { name: "Thoát ứng dụng" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Thoát" }));
    expect(await screen.findByText("OT Manager đã dừng. Có thể đóng tab này.")).toBeVisible();
  });

  it("says the application stopped even if the answer never arrives", async () => {
    await open(undefined, { "POST /api/shutdown": { status: 500, body: { error: "x" } } });
    await userEvent.click(screen.getByRole("button", { name: "Thoát ứng dụng" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Thoát" }));
    expect(await screen.findByText(/đã dừng/)).toBeVisible();
  });

  it("lists the automatic backups and where they are kept", async () => {
    stubApi({ "GET /api/backups": { body: { dir: "/data/backups", files: [{ name: "ot-manager-20261130-090000.db", size: 20480, at: "2026-11-30T02:00:00Z" }] } } });
    renderScreen(<Data />);
    expect(await screen.findByText("/data/backups")).toBeVisible();
    expect(screen.getByText("ot-manager-20261130-090000.db")).toBeVisible();
    expect(screen.getByText(/20 KB/)).toBeVisible();
  });

  it("says nothing about backups it could not read", async () => {
    stubApi({ "GET /api/backups": { status: 500, body: { error: "x" } } });
    renderScreen(<Data />);
    expect(await screen.findByText("Sao lưu tự động")).toBeVisible();
    expect(screen.queryByText(/ot-manager-/)).toBeNull();
  });
});
