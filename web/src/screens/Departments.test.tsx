import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Departments } from "./Departments";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const open = async () => {
  renderScreen(<Departments />);
  await screen.findByRole("cell", { name: "Phòng Bảo trì" });
};

describe("Departments", () => {
  it("lists the departments with their rest days", async () => {
    stubApi();
    await open();
    expect(screen.getByRole("cell", { name: "BTR" })).toBeVisible();
    expect(screen.getAllByText("Có").length).toBeGreaterThan(0);
  });

  it("can be sorted by every column", async () => {
    stubApi();
    await open();
    await exerciseTable("Phòng ban");
  });

  it("adds a department, suggesting its code from the name", async () => {
    const api = stubApi({ "GET /api/departments/suggest-key": { body: { key: "KTO" } }, "POST /api/departments": { body: { id: 3 } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm phòng ban" }));
    await userEvent.type(screen.getByLabelText("Tên phòng ban"), "Phòng Kế toán");
    await userEvent.tab();
    await waitFor(() => expect(screen.getByLabelText(/Mã phòng/)).toHaveValue("KTO"));
    await userEvent.click(screen.getByRole("checkbox", { name: "Nghỉ thứ bảy" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Nghỉ chủ nhật" }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/departments"));
    expect(api.bodies[api.calls.indexOf("POST /api/departments")]).toEqual({ name: "Phòng Kế toán", key: "KTO", satOff: true, sunOff: false });
    expect(await screen.findByText("Đã thêm phòng ban.")).toBeVisible();
  });

  it("does not suggest a code over one the user typed, or without a name, or when the suggestion fails", async () => {
    const api = stubApi({ "GET /api/departments/suggest-key": { status: 500, body: { error: "x" } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm phòng ban" }));
    await userEvent.tab();
    await userEvent.type(screen.getByLabelText("Tên phòng ban"), "Kho");
    await userEvent.tab();
    await waitFor(() => expect(api.calls.some((c) => c.includes("suggest-key"))).toBe(true));
    expect(screen.getByLabelText(/Mã phòng/)).toHaveValue("");
    await userEvent.type(screen.getByLabelText(/Mã phòng/), "kho");
    expect(screen.getByLabelText(/Mã phòng/)).toHaveValue("KHO");
    await userEvent.click(screen.getByLabelText("Tên phòng ban"));
    await userEvent.tab();
    expect(api.calls.filter((c) => c.includes("suggest-key"))).toHaveLength(1);
  });

  it("edits a department but not its code", async () => {
    const api = stubApi({ "PUT /api/departments/1": { body: { id: 1 } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Sửa Phòng Bảo trì" }));
    expect(screen.getByLabelText(/Mã phòng/)).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/departments/1"));
    expect(await screen.findByText("Đã lưu phòng ban.")).toBeVisible();
  });

  it("shows the server's message", async () => {
    stubApi({ "POST /api/departments": { status: 400, body: { error: "Mã phòng gồm 3–4 chữ cái." } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm phòng ban" }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Mã phòng gồm 3–4 chữ cái.")).toBeVisible();
  });

  it("deletes after confirming, or explains why not", async () => {
    stubApi({ "DELETE /api/departments/1": { status: 400, body: { error: "Phòng còn nhân sự." } }, "DELETE /api/departments/2": {} });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Xóa Phòng Bảo trì" }));
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    await userEvent.click(screen.getByRole("button", { name: "Xóa Phòng Bảo trì" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Phòng còn nhân sự.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Xóa Phòng Kho" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa phòng ban.")).toBeVisible();
  });
});
