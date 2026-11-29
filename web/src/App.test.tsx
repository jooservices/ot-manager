import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { renderScreen, stubApi } from "./test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

describe("App", () => {
  it("shows a spinner while loading and the shell afterwards", async () => {
    stubApi();
    renderScreen(<App />, false);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Duyệt OT" })).toBeVisible();
  });

  it("explains a start-up failure", async () => {
    stubApi({ "GET /api/bootstrap": { status: 500, body: { error: "Không mở được dữ liệu" } } });
    renderScreen(<App />, false);
    expect(await screen.findByText("Không mở được dữ liệu")).toBeVisible();
  });

  it("shows a calculation failure above the screen", async () => {
    stubApi({ "GET /api/calculation": { status: 500, body: { error: "Tính lỗi" } } });
    renderScreen(<App />, false);
    expect(await screen.findByText("Tính lỗi")).toBeVisible();
  });

  it.each([
    ["#cham-cong", "Chấm công"],
    ["#tinh-ot", "Tính OT"],
    ["#tinh-ot-chi-tiet", "Tính OT"],
    ["#tinh-ot-phong", "Tính OT"],
    ["#tinh-ot-nhieu-thang", "Tính OT"],
    ["#nhan-su", "Nhân sự"],
    ["#phong-ban", "Phòng ban"],
    ["#ngay-le", "Ngày lễ"],
    ["#quy-tac-ot", "Quy tắc OT"],
    ["#du-lieu", "Dữ liệu"],
    ["#nhat-ky", "Nhật ký"],
  ])("shows %s", async (hash, title) => {
    window.location.hash = hash;
    stubApi({ "GET /api/data/ot": { body: { rows: [], ids: [], batchIds: [], batches: [], conflicts: [] } }, "GET /api/data/bcc": { body: { rows: [], ids: [], batchIds: [], batches: [], conflicts: [] } }, "GET /api/log": { body: { entries: [] } } });
    renderScreen(<App />, false);
    expect(await screen.findByRole("heading", { name: title })).toBeVisible();
  });

  it("moves between screens with the sidebar", async () => {
    stubApi({ "GET /api/data/ot": { body: { rows: [], ids: [], batchIds: [], batches: [], conflicts: [] } } });
    renderScreen(<App />, false);
    await screen.findByRole("heading", { name: "Duyệt OT" });
    await userEvent.click(screen.getByRole("link", { name: /Phòng ban/ }));
    expect(await screen.findByRole("heading", { name: "Phòng ban" })).toBeVisible();
  });

  it("asks before leaving rules that were changed but not saved, and discards them on request", async () => {
    window.location.hash = "#quy-tac-ot";
    stubApi();
    renderScreen(<App />, false);
    const month = await screen.findByLabelText(/^Mỗi tháng \(giờ\)/);
    await userEvent.clear(month);
    await userEvent.type(month, "30");
    await userEvent.click(screen.getByRole("link", { name: /Nhân sự/ }));
    expect(await screen.findByText("Có thay đổi chưa lưu")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.getByRole("heading", { name: "Quy tắc OT" })).toBeVisible();
    await userEvent.click(screen.getByRole("link", { name: /Nhân sự/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Rời trang" }));
    await waitFor(() => expect(window.location.hash).toBe("#nhan-su"));
    expect(await screen.findByRole("heading", { name: "Nhân sự" })).toBeVisible();
  });
});
