import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Holidays } from "./Holidays";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const open = async () => {
  renderScreen(<Holidays />);
  await screen.findByRole("cell", { name: "Quốc khánh" });
};

describe("Holidays", () => {
  it("lists the holidays with their weekday", async () => {
    stubApi();
    await open();
    expect(screen.getByText("02/09/2026")).toBeVisible();
    expect(screen.getByRole("cell", { name: "Thứ tư" })).toBeVisible();
  });

  it("can be sorted by every column", async () => {
    stubApi();
    await open();
    await exerciseTable("Ngày lễ");
  });

  it("adds one day", async () => {
    const api = stubApi({ "POST /api/holidays": { body: { day: "2026-12-25" } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));
    await userEvent.type(screen.getByLabelText("Tên ngày lễ"), "Giáng sinh");
    await userEvent.type(screen.getByLabelText("Từ ngày"), "2026-12-25");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/holidays"));
    expect(api.bodies[api.calls.indexOf("POST /api/holidays")]).toEqual({ day: "2026-12-25", name: "Giáng sinh" });
    expect(await screen.findByText("Đã thêm ngày lễ.")).toBeVisible();
  });

  it("adds a range of days", async () => {
    const api = stubApi({ "POST /api/holidays/range": { body: { count: 3 } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));
    await userEvent.type(screen.getByLabelText("Tên ngày lễ"), "Tết");
    await userEvent.type(screen.getByLabelText("Từ ngày"), "2027-02-01");
    await userEvent.type(screen.getByLabelText(/Đến ngày/), "2027-02-03");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/holidays/range"));
    expect(api.bodies[api.calls.indexOf("POST /api/holidays/range")]).toEqual({ from: "2027-02-01", to: "2027-02-03", name: "Tết" });
  });

  it("treats the same first and last day as one day", async () => {
    const api = stubApi({ "POST /api/holidays": { body: { day: "2027-02-01" } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));
    await userEvent.type(screen.getByLabelText("Tên ngày lễ"), "Tết");
    await userEvent.type(screen.getByLabelText("Từ ngày"), "2027-02-01");
    await userEvent.type(screen.getByLabelText(/Đến ngày/), "2027-02-01");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/holidays"));
  });

  it("shows the server's message", async () => {
    stubApi({ "POST /api/holidays": { status: 400, body: { error: "Ngày không hợp lệ." } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm ngày lễ" }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Ngày không hợp lệ.")).toBeVisible();
  });

  it("deletes a holiday after confirming, or explains why not", async () => {
    stubApi({ "DELETE /api/holidays/2026-09-02": { status: 404, body: { error: "Không tìm thấy dữ liệu." } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Xóa Quốc khánh" }));
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    await userEvent.click(screen.getByRole("button", { name: "Xóa Quốc khánh" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Không tìm thấy dữ liệu.")).toBeVisible();
  });

  it("deletes a holiday", async () => {
    stubApi({ "DELETE /api/holidays/2026-09-02": {} });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Xóa Quốc khánh" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa ngày lễ.")).toBeVisible();
  });
});
