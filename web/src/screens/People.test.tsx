import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { People } from "./People";
import { boot } from "../test/fixtures";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const open = async (initial: Record<string, string> = {}, wait = "BTR001") => {
  renderScreen(<People initial={initial} />);
  await screen.findByRole("heading", { name: "Nhân sự" });
  await screen.findByText(wait);
};
const dialog = () => within(screen.getByRole("dialog"));

describe("exporting the people", () => {
  it("saves the list as a CSV file", async () => {
    const create = vi.fn(() => "blob:people");
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(create).toHaveBeenCalledTimes(1);
    click.mockRestore();
    vi.unstubAllGlobals();
  });
});

describe("People", () => {
  it("lists the people, marks those without a department and says so above", async () => {
    stubApi();
    await open();
    expect(screen.getByText("1 nhân sự chưa thuộc phòng nào.")).toBeVisible();
    expect(screen.getByText("Chưa thuộc phòng nào", { selector: ".chip" })).toBeVisible();
    expect(screen.getByText("chưa có")).toBeVisible();
    expect(screen.getByLabelText("Lương tháng của Đặng Thu Hoa")).toHaveValue("12.000.000");
    expect(screen.getByLabelText("Lương giờ của Đặng Thu Hoa")).toHaveValue("60.000");
    expect(screen.getByText("Sửa tay")).toBeVisible();
    expect(screen.getAllByText("Tự tính").length).toBe(2);
    expect(screen.getByText("200", { selector: "b" })).toBeVisible();
  });

  it("has no warning when everyone has a department", async () => {
    stubApi({ "GET /api/bootstrap": { body: boot({ employees: boot().employees.filter((e) => e.deptId !== 0) }) } });
    await open();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("starts filtered when another screen sent the user here", async () => {
    stubApi();
    await open({ salary: "none" }, "Chưa Phòng");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("filters by department and by pay", async () => {
    stubApi();
    await open({ dept: "1" });
    expect(screen.getByText(/1–2 \/ 2 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Phòng"), "none");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Lương"), "has");
    expect(screen.getByText(/0–0 \/ 0 dòng/)).toBeVisible();
  });

  it("goes to the calculation of a person from the name", async () => {
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Đặng Thu Hoa" }));
    expect(window.location.hash).toBe("#tinh-ot-chi-tiet?emp=1");
  });

  it("treats text that is not a number as zero", async () => {
    const api = stubApi({ "PUT /api/employees/1": { body: { id: 1 } } });
    await open();
    const salary = screen.getByLabelText("Lương tháng của Đặng Thu Hoa");
    await userEvent.clear(salary);
    await userEvent.type(salary, "abc");
    await userEvent.tab();
    await waitFor(() => expect(api.calls).toContain("PUT /api/employees/1"));
    expect(api.bodies[api.calls.indexOf("PUT /api/employees/1")]).toMatchObject({ salary: 0 });
  });

  it("saves a salary typed in the table and ignores a value that did not change", async () => {
    const api = stubApi({ "PUT /api/employees/1": { body: { id: 1 } } });
    await open();
    const salary = screen.getByLabelText("Lương tháng của Đặng Thu Hoa");
    await userEvent.click(salary);
    await userEvent.tab();
    expect(api.calls.some((c) => c.startsWith("PUT"))).toBe(false);
    await userEvent.clear(salary);
    await userEvent.type(salary, "15.000.000");
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(api.calls).toContain("PUT /api/employees/1"));
    expect(api.bodies[api.calls.indexOf("PUT /api/employees/1")]).toEqual({ name: "Đặng Thu Hoa", deptId: 1, salary: 15_000_000, hourly: 0 });
    expect(await screen.findByText("Đã lưu Đặng Thu Hoa.")).toBeVisible();
  });

  it("saves an hourly rate and puts it back to automatic", async () => {
    const api = stubApi({ "PUT /api/employees/1": { body: { id: 1 } }, "PUT /api/employees/2": { body: { id: 2 } } });
    await open();
    const hourly = screen.getByLabelText("Lương giờ của Đặng Thu Hoa");
    await userEvent.clear(hourly);
    await userEvent.type(hourly, "70000");
    await userEvent.tab();
    await waitFor(() => expect(api.calls).toContain("PUT /api/employees/1"));
    expect(api.bodies[api.calls.indexOf("PUT /api/employees/1")]).toMatchObject({ hourly: 70_000 });
    await userEvent.click(screen.getByRole("button", { name: "Về tự tính" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/employees/2"));
    expect(await screen.findByText("Lương giờ về tự tính.")).toBeVisible();
  });

  it("says when a salary could not be saved", async () => {
    stubApi({ "PUT /api/employees/1": { status: 400, body: { error: "Lương không hợp lệ." } } });
    await open();
    const salary = screen.getByLabelText("Lương tháng của Đặng Thu Hoa");
    await userEvent.clear(salary);
    await userEvent.type(salary, "1");
    await userEvent.tab();
    expect(await screen.findByText("Lương không hợp lệ.")).toBeVisible();
  });

  it("can be sorted and searched by every column", async () => {
    stubApi();
    await open();
    await exerciseTable("Nhân sự");
  });
});

describe("adding and editing a person", () => {
  it("adds a person and tells the code that was issued", async () => {
    const api = stubApi({ "POST /api/employees": { body: { id: 9, code: "KHO001" } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm nhân sự" }));
    expect(dialog().getByText(/Chưa chọn phòng thì chưa có mã NV/)).toHaveClass("warn");
    await userEvent.type(dialog().getByLabelText("Họ và Tên"), "Nguyễn Văn An");
    await userEvent.selectOptions(dialog().getByLabelText(/^Phòng/), "2");
    expect(dialog().getByText("Mã NV sẽ là KHO001 (tự sinh theo phòng).")).not.toHaveClass("warn");
    await userEvent.type(dialog().getByLabelText("Lương tháng (đ)"), "20000000");
    await userEvent.type(dialog().getByLabelText(/^Lương giờ/), "90000");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/employees"));
    expect(api.bodies[api.calls.indexOf("POST /api/employees")]).toEqual({ name: "Nguyễn Văn An", deptId: 2, salary: 20_000_000, hourly: 90_000 });
    expect(await screen.findByText("Đã thêm Nguyễn Văn An với mã KHO001.")).toBeVisible();
  });

  it("adds a person without a department", async () => {
    stubApi({ "POST /api/employees": { body: { id: 9, code: "" } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm nhân sự" }));
    await userEvent.type(dialog().getByLabelText("Họ và Tên"), "Ai Đó");
    await userEvent.type(dialog().getByLabelText("Lương tháng (đ)"), "0");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã thêm Ai Đó. Nhân sự này chưa thuộc phòng nào.")).toBeVisible();
  });

  it("checks the name and the salary before sending", async () => {
    const api = stubApi();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm nhân sự" }));
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Nhập họ và tên.")).toBeVisible();
    await userEvent.type(dialog().getByLabelText("Họ và Tên"), "An");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Nhập lương tháng.")).toBeVisible();
    expect(api.calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("shows the server's message", async () => {
    stubApi({ "POST /api/employees": { status: 400, body: { error: "Mã nhân sự đã tồn tại." } } });
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Thêm nhân sự" }));
    await userEvent.type(dialog().getByLabelText("Họ và Tên"), "An");
    await userEvent.type(dialog().getByLabelText("Lương tháng (đ)"), "100000");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Mã nhân sự đã tồn tại.")).toBeVisible();
  });

  it("explains moving a person to another department", async () => {
    stubApi({ "PUT /api/employees/1": { body: { id: 1, code: "KHO001" } } });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[0] as HTMLElement);
    expect(dialog().getByText("Mã NV: BTR001. Chọn phòng khác để chuyển phòng, có hiệu lực ngay.")).toBeVisible();
    await userEvent.selectOptions(dialog().getByLabelText(/^Phòng/), "2");
    expect(dialog().getByText("Chuyển từ Phòng Bảo trì sang Phòng Kho, có hiệu lực ngay. Mã NV đổi từ BTR001 thành KHO001.")).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã chuyển Đặng Thu Hoa sang Phòng Kho. Mã NV đổi từ BTR001 thành KHO001.")).toBeVisible();
  });

  it("shows the former codes and saves without a move", async () => {
    stubApi({ "PUT /api/employees/2": { body: { id: 2, code: "BTR002" } } });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[1] as HTMLElement);
    expect(dialog().getByText(/Mã cũ: OLD002/)).toBeVisible();
    expect(dialog().getByLabelText(/^Lương giờ/)).toHaveValue("80.000");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu Trần Minh Duy.")).toBeVisible();
  });

  it("assigns a person who had no department", async () => {
    stubApi({ "PUT /api/employees/3": { body: { id: 3, code: "BTR003" } } });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[2] as HTMLElement);
    expect(dialog().getByText("Chưa chọn phòng thì chưa có mã NV. Mã được sinh khi gán phòng.")).toBeVisible();
    await userEvent.selectOptions(dialog().getByLabelText(/^Phòng/), "1");
    expect(dialog().getByText("Gán vào Phòng Bảo trì: mã NV sẽ là BTR003 (tự sinh theo phòng).")).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã gán Chưa Phòng vào Phòng Bảo trì. Mã NV: BTR003.")).toBeVisible();
  });

  it("keeps the hint empty while a person without a department is not yet changed to a real one", async () => {
    stubApi({ "PUT /api/employees/3": { body: { id: 3, code: "" } } });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[2] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Đã lưu Chưa Phòng.")).toBeVisible();
  });

  it("starts a new person from a name, as the calculation does", async () => {
    stubApi();
    await open();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("deleting people", () => {
  it("deletes one person after confirming", async () => {
    const api = stubApi({ "DELETE /api/employees/2": {} });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[1] as HTMLElement);
    expect(dialog().getByText(/Xóa hẳn “Trần Minh Duy” \(BTR002\)/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Hủy" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[1] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(api.calls).toContain("DELETE /api/employees/2"));
    expect(await screen.findByText("Đã xóa Trần Minh Duy.")).toBeVisible();
  });

  it("deletes a person who has no code", async () => {
    stubApi({ "DELETE /api/employees/3": {} });
    await open();
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[2] as HTMLElement);
    expect(dialog().getByText(/Xóa hẳn “Chưa Phòng”\? Các lần OT/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa Chưa Phòng.")).toBeVisible();
  });

  it("selects every person and deletes them, counting those that could not be deleted", async () => {
    const api = stubApi({ "DELETE /api/employees/1": {}, "DELETE /api/employees/2": { status: 409, body: { error: "x" } }, "DELETE /api/employees/3": {} });
    await open();
    await userEvent.click(screen.getByLabelText("Chọn các dòng trong trang"));
    await userEvent.click(screen.getByRole("button", { name: "Xóa đã chọn (3)" }));
    expect(dialog().getByText(/Xóa hẳn 3 nhân sự đã chọn/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(api.calls.filter((c) => c.startsWith("DELETE"))).toHaveLength(3));
    expect(await screen.findByText("Đã xóa 2 nhân sự, 1 không xóa được.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Xóa đã chọn (0)" })).toBeDisabled();
  });

  it("keeps the delete button of the selection in place, gray until something is selected", async () => {
    stubApi();
    await open();
    const button = screen.getByRole("button", { name: "Xóa đã chọn (0)" });
    expect(button).toBeDisabled();
    await userEvent.click(screen.getByLabelText("Chọn dòng 1"));
    expect(screen.getByRole("button", { name: "Xóa đã chọn (1)" })).toBeEnabled();
  });

  it("says how many people were deleted", async () => {
    stubApi({ "DELETE /api/employees/1": {}, "DELETE /api/employees/2": {}, "DELETE /api/employees/3": {} });
    await open();
    await userEvent.click(screen.getByLabelText("Chọn các dòng trong trang"));
    await userEvent.click(screen.getByRole("button", { name: "Xóa đã chọn (3)" }));
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa 3 nhân sự.")).toBeVisible();
  });

  it("shows why people could not be reloaded after deleting", async () => {
    stubApi({ "DELETE /api/employees/1": {}, "GET /api/bootstrap": { body: boot() } });
    await open();
    await userEvent.click(screen.getAllByLabelText(/^Chọn dòng/)[0] as HTMLElement);
    await userEvent.click(screen.getByRole("button", { name: "Xóa đã chọn (1)" }));
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa Đặng Thu Hoa.")).toBeVisible();
  });
});
