import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DepartmentDialog, Departments } from "./Departments";
import { boot } from "../test/fixtures";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const open = async () => {
  renderScreen(<Departments />);
  await screen.findByText("Phòng Bảo trì");
};
const dialog = () => within(screen.getByRole("dialog"));

describe("Departments", () => {
  it("lists the departments with their rest days and working days", async () => {
    stubApi();
    await open();
    expect(screen.getByText("BTR", { selector: "b" })).toBeVisible();
    expect(screen.getByText("Còn 2 nhân sự")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Xóa" })[0]).toBeDisabled();
  });

  it("shows every combination of rest days", async () => {
    const depts = [
      { id: 1, key: "AAA", name: "A", satOff: true, sunOff: true, seq: 0, ordinaryCap: 0, people: 0 },
      { id: 2, key: "BBB", name: "B", satOff: false, sunOff: false, seq: 0, ordinaryCap: 0, people: 0 },
    ];
    stubApi({ "GET /api/bootstrap": { body: boot({ departments: depts }) } });
    renderScreen(<Departments />);
    expect(await screen.findByText("Không có")).toBeVisible();
  });

  it("goes to the people of a department", async () => {
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "2" }));
    expect(window.location.hash).toBe("#nhan-su?dept=1");
  });

  it("filters by rest days and by whether there are people", async () => {
    stubApi();
    await open();
    await userEvent.selectOptions(screen.getByLabelText("Ngày nghỉ"), "sat");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Ngày nghỉ"), "sun");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Ngày nghỉ"), "none");
    expect(screen.getByText(/0–0 \/ 0 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Ngày nghỉ"), "");
    await userEvent.selectOptions(screen.getByLabelText("Nhân sự"), "has");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Nhân sự"), "empty");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("can be sorted by every column", async () => {
    stubApi();
    await open();
    await exerciseTable("Phòng ban");
  });

  it("adds a department and suggests its key from the name until the user types one", async () => {
    const api = stubApi({ "GET /api/departments/suggest-key": { body: { key: "KTO" } }, "POST /api/departments": { body: { id: 3 } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm phòng" }));
    await userEvent.type(dialog().getByLabelText("Tên phòng"), "Phòng Kế toán");
    await waitFor(() => expect(dialog().getByLabelText(/^Key phòng/)).toHaveValue("KTO"));
    await userEvent.click(dialog().getByRole("checkbox", { name: "Thứ Bảy" }));
    await userEvent.click(dialog().getByRole("checkbox", { name: "Chủ nhật" }));
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/departments"));
    expect(api.bodies[api.calls.indexOf("POST /api/departments")]).toEqual({ name: "Phòng Kế toán", key: "KTO", satOff: true, sunOff: false, ordinaryCap: 0 });
    expect(await screen.findByText("Đã lưu Phòng Kế toán.")).toBeVisible();
  });

  it("starts from a name found in a file and suggests its key at once", async () => {
    stubApi({ "GET /api/departments/suggest-key": { body: { key: "BTR" } } });
    renderScreen(<DepartmentDialog department={null} prefill="BẢO TRÌ" onClose={() => undefined} />);
    expect(await screen.findByLabelText("Tên phòng")).toHaveValue("BẢO TRÌ");
    await waitFor(() => expect(screen.getByLabelText(/^Key phòng/)).toHaveValue("BTR"));
  });

  it("copes with a key that cannot be suggested for a name from a file", async () => {
    stubApi({ "GET /api/departments/suggest-key": { status: 500, body: { error: "x" } } });
    renderScreen(<DepartmentDialog department={null} prefill="KHO" onClose={() => undefined} />);
    expect(await screen.findByLabelText(/^Key phòng/)).toHaveValue("");
  });

  it("stops suggesting once the user types a key, and copes with a failed suggestion", async () => {
    const api = stubApi({ "GET /api/departments/suggest-key": { status: 500, body: { error: "x" } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm phòng" }));
    await userEvent.type(dialog().getByLabelText("Tên phòng"), "K");
    await waitFor(() => expect(api.calls.some((c) => c.includes("suggest-key"))).toBe(true));
    await userEvent.type(dialog().getByLabelText(/^Key phòng/), "kho");
    expect(dialog().getByLabelText(/^Key phòng/)).toHaveValue("kho");
    const before = api.calls.filter((c) => c.includes("suggest-key")).length;
    await userEvent.type(dialog().getByLabelText("Tên phòng"), "ho");
    expect(api.calls.filter((c) => c.includes("suggest-key"))).toHaveLength(before);
  });

  it("checks the name and the key before sending", async () => {
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm phòng" }));
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Nhập tên phòng.")).toBeVisible();
    await userEvent.type(dialog().getByLabelText("Tên phòng"), "Kho");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Key phải gồm 3 đến 4 chữ cái.")).toBeVisible();
  });

  it("keeps the daily cap of ordinary days the department already has and can change it", async () => {
    const api = stubApi({ "PUT /api/departments/1": { body: { id: 1 } } });
    await open();
    expect(screen.getByText("4 giờ")).toBeVisible();
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[0] as HTMLElement);
    const cap = dialog().getByLabelText("Giới hạn OT ngày thường (giờ)");
    expect(cap).toHaveValue("4");
    await userEvent.clear(cap);
    await userEvent.type(cap, "4,75");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/departments/1"));
    expect(api.bodies[api.calls.indexOf("PUT /api/departments/1")]).toMatchObject({ ordinaryCap: 285 });
  });

  it("uses the company rule when the cap is left empty and refuses an impossible one", async () => {
    const api = stubApi({ "PUT /api/departments/1": { body: { id: 1 } } });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[0] as HTMLElement);
    const cap = dialog().getByLabelText("Giới hạn OT ngày thường (giờ)");
    await userEvent.clear(cap);
    await userEvent.type(cap, "30");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText(/phải từ 0,25 đến 24 giờ/)).toBeVisible();
    await userEvent.clear(cap);
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/departments/1"));
    expect(api.bodies[api.calls.indexOf("PUT /api/departments/1")]).toMatchObject({ ordinaryCap: 0 });
  });

  it("shows the server's message", async () => {
    stubApi({ "POST /api/departments": { status: 400, body: { error: "Key đã được dùng." } }, "GET /api/departments/suggest-key": { body: { key: "KHO" } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm phòng" }));
    await userEvent.type(dialog().getByLabelText("Tên phòng"), "Kho");
    await waitFor(() => expect(dialog().getByLabelText(/^Key phòng/)).toHaveValue("KHO"));
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Key đã được dùng.")).toBeVisible();
  });

  it("edits a department but not its key, and tells the calculation will change", async () => {
    const api = stubApi({ "PUT /api/departments/1": { body: { id: 1 } } });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[0] as HTMLElement);
    expect(dialog().getByLabelText(/^Key phòng/)).toHaveAttribute("readonly");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/departments/1"));
    expect(await screen.findByText(/Đã lưu phòng. Ngày nghỉ của phòng ảnh hưởng/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Xem Tính OT" })).toHaveAttribute("href", "#tinh-ot");
  });

  it("deletes a department after confirming, or says why not", async () => {
    stubApi({ "DELETE /api/departments/2": {} });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[1] as HTMLElement);
    expect(dialog().getByText(/Xóa “Phòng Kho” \(KHO\)\?/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Hủy" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[1] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa Phòng Kho.")).toBeVisible();
  });

  it("shows why a department could not be deleted", async () => {
    stubApi({ "DELETE /api/departments/2": { status: 409, body: { error: "Đang được dùng." } } });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[1] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đang được dùng.")).toBeVisible();
  });

  it("selects every department, deletes the empty ones and keeps those with people", async () => {
    const api = stubApi({ "DELETE /api/departments/2": {} });
    await open();
    await userEvent.click(screen.getByLabelText("Chọn các dòng trong trang"));
    await userEvent.click(screen.getByRole("button", { name: "Xóa đã chọn (2)" }));
    expect(dialog().getByText(/Phòng còn nhân sự sẽ được giữ lại/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(api.calls).toContain("DELETE /api/departments/2"));
    expect(api.calls.filter((c) => c.startsWith("DELETE"))).toHaveLength(1);
    expect(await screen.findByText("Đã xóa 1 phòng, 1 không xóa được.")).toBeVisible();
  });

  it("says how many departments were deleted", async () => {
    const empty = boot().departments.map((d) => ({ ...d, people: 0 }));
    stubApi({ "GET /api/bootstrap": { body: boot({ departments: empty }) }, "DELETE /api/departments/1": {}, "DELETE /api/departments/2": {} });
    renderScreen(<Departments />);
    await screen.findByText("Phòng Bảo trì");
    await userEvent.click(screen.getByLabelText("Chọn các dòng trong trang"));
    await userEvent.click(screen.getByRole("button", { name: "Xóa đã chọn (2)" }));
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa 2 phòng.")).toBeVisible();
  });
});
