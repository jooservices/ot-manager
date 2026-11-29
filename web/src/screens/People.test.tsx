import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { People } from "./People";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const open = async (initial: Record<string, string> = {}, wait = "BTR001") => {
  renderScreen(<People initial={initial} />);
  await screen.findByRole("heading", { name: "Nhân sự" });
  await screen.findByRole("cell", { name: wait });
};

describe("People", () => {
  it("lists the people with their department and pay", async () => {
    stubApi();
    await open();
    expect(screen.getAllByRole("cell", { name: "Phòng Bảo trì" }).length).toBe(2);
    expect(screen.getByText("12.000.000")).toBeVisible();
    expect(screen.getAllByText("tính từ lương tháng").length).toBeGreaterThan(0);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("can be sorted by every column", async () => {
    stubApi();
    await open();
    await exerciseTable("Nhân sự");
  });

  it("starts filtered when another screen sent the user here", async () => {
    stubApi();
    await open({ salary: "none" }, "Chưa Phòng");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    expect(screen.getByRole("cell", { name: "Chưa Phòng" })).toBeVisible();
  });

  it("filters by department and by pay", async () => {
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("combobox", { name: "Lương" }));
    await userEvent.click(await screen.findByRole("option", { name: "Đã có lương" }));
    expect(screen.getByText("1–2 / 2")).toBeVisible();
    await userEvent.click(screen.getByRole("combobox", { name: "Phòng" }));
    await userEvent.click(await screen.findByRole("option", { name: "Phòng Kho" }));
    expect(screen.getByText("0 / 0")).toBeVisible();
  });

  it("can show the former codes", async () => {
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Chọn cột hiển thị" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mã cũ" }));
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByRole("cell", { name: "OLD002" })).toBeVisible();
  });

  it("adds a person", async () => {
    const api = stubApi({ "POST /api/employees": { body: { id: 9 } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm nhân sự" }));
    await userEvent.type(screen.getByLabelText("Họ và Tên"), "Nguyễn Văn An");
    await userEvent.click(screen.getAllByRole("combobox", { name: "Phòng" }).at(-1) as HTMLElement);
    await userEvent.click(await screen.findByRole("option", { name: "Phòng Kho" }));
    await userEvent.type(screen.getByLabelText("Lương tháng (đ)"), "20.000.000");
    await userEvent.type(screen.getByLabelText(/Lương giờ/), "90000");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/employees"));
    const body = api.bodies[api.calls.indexOf("POST /api/employees")];
    expect(body).toEqual({ name: "Nguyễn Văn An", deptId: 2, salary: 20_000_000, hourly: 90_000 });
    expect(await screen.findByText("Đã thêm nhân sự.")).toBeVisible();
  });

  it("shows the server's message when adding fails", async () => {
    stubApi({ "POST /api/employees": { status: 400, body: { error: "Nhập họ và tên." } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm nhân sự" }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Nhập họ và tên.")).toBeVisible();
  });

  it("edits a person who has an hourly rate", async () => {
    stubApi({ "PUT /api/employees/2": { body: { id: 2 } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Sửa Trần Minh Duy" }));
    expect(screen.getByLabelText(/Lương giờ/)).toHaveValue("80000");
  });

  it("edits a person and warns when the department changes", async () => {
    const api = stubApi({ "PUT /api/employees/1": { body: { id: 1 } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Sửa Đặng Thu Hoa" }));
    expect(screen.queryByText(/Chuyển phòng có hiệu lực ngay/)).toBeNull();
    await userEvent.click(screen.getAllByRole("combobox", { name: "Phòng" }).at(-1) as HTMLElement);
    await userEvent.click(await screen.findByRole("option", { name: "Phòng Kho" }));
    expect(screen.getByText(/Chuyển phòng có hiệu lực ngay/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/employees/1"));
    expect(await screen.findByText("Đã lưu nhân sự.")).toBeVisible();
  });

  it("deletes a person after confirming, and shows a failure", async () => {
    stubApi({ "DELETE /api/employees/1": { status: 409, body: { error: "Đang được dùng." } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Xóa Đặng Thu Hoa" }));
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    await userEvent.click(screen.getByRole("button", { name: "Xóa Đặng Thu Hoa" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đang được dùng.")).toBeVisible();
  });

  it("deletes a person", async () => {
    const api = stubApi({ "DELETE /api/employees/2": {} });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Xóa Trần Minh Duy" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(api.calls).toContain("DELETE /api/employees/2"));
    expect(await screen.findByText("Đã xóa nhân sự.")).toBeVisible();
  });

  it("filters by department when sent here with one", async () => {
    stubApi();
    await open({ dept: "1" });
    expect(screen.getByText("1–2 / 2")).toBeVisible();
  });
});
