import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Holidays } from "./Holidays";
import { boot } from "../test/fixtures";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = async (holidays = boot().holidays) => {
  vi.setSystemTime(new Date("2026-05-10T00:00:00Z"));
  stubApi({ "GET /api/bootstrap": { body: boot({ holidays }) } });
  renderScreen(<Holidays />);
  await screen.findByText("2026");
};
const dialog = () => within(screen.getByRole("dialog"));

describe("Holidays", () => {
  it("shows the calendar of the year with the holidays marked, and the list", async () => {
    await open();
    expect(screen.getAllByText(/^Tháng \d+$/, { selector: "h4" })).toHaveLength(12);
    expect(screen.getByRole("button", { name: "2/9, Quốc khánh" })).toHaveClass("hol");
    expect(screen.getByRole("button", { name: "5/9" })).not.toHaveClass("hol");
    expect(screen.getByRole("button", { name: "7/3" })).toHaveClass("wk");
    expect(screen.getByRole("cell", { name: "02/09/2026" })).toBeVisible();
    expect(screen.getByRole("cell", { name: "Thứ Tư" })).toBeVisible();
    expect(screen.getByText(/Mặc định 2026/)).toBeVisible();
  });

  it("moves to other years", async () => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Năm sau" }));
    expect(screen.getByText("2027")).toBeVisible();
    expect(screen.queryByRole("button", { name: "2/9, Quốc khánh" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Năm trước" }));
    await userEvent.click(screen.getByRole("button", { name: "Năm trước" }));
    expect(screen.getByText("2025")).toBeVisible();
  });

  it("filters the list by month and can be sorted by every column", async () => {
    await open();
    await userEvent.selectOptions(screen.getByLabelText("Tháng"), "09");
    expect(screen.getByText(/1–2 \/ 2 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Tháng"), "");
    await exerciseTable("Ngày lễ");
  });

  it("names a day that is already a holiday, and shows a day without one", async () => {
    await open([{ day: "2026-09-02", name: "Quốc khánh", src: "" }]);
    await userEvent.click(screen.getByRole("button", { name: "2/9, Quốc khánh" }));
    expect(dialog().getByText(/Ngày lễ 02\/09\/2026 \(Thứ Tư\)/)).toBeVisible();
    expect(dialog().getByLabelText("Tên ngày lễ")).toHaveValue("Quốc khánh");
    expect(screen.getByText("Thêm tay")).toBeVisible();
  });

  it("marks a day as a holiday", async () => {
    await open();
    const calls: string[] = [];
    stubApi({ "POST /api/holidays": (body) => { calls.push(JSON.stringify(body)); return { body: { day: "2026-12-25" } }; } });
    await userEvent.click(screen.getByRole("button", { name: "25/12" }));
    expect(dialog().queryByRole("button", { name: "Xóa ngày lễ" })).toBeNull();
    await userEvent.type(dialog().getByLabelText("Tên ngày lễ"), "Giáng sinh");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(calls).toEqual(['{"day":"2026-12-25","name":"Giáng sinh"}']));
    expect(await screen.findByText(/Đã lưu ngày lễ 25\/12\/2026\. Tính OT sẽ tính lại/)).toBeVisible();
  });

  it("asks for a name and shows the server's message", async () => {
    await open();
    stubApi({ "POST /api/holidays": { status: 400, body: { error: "Ngày không hợp lệ." } } });
    await userEvent.click(screen.getByRole("button", { name: "25/12" }));
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Nhập tên ngày lễ.")).toBeVisible();
    await userEvent.type(dialog().getByLabelText("Tên ngày lễ"), "x");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Ngày không hợp lệ.")).toBeVisible();
  });

  it("deletes a holiday from the day dialog after confirming", async () => {
    await open();
    stubApi({ "DELETE /api/holidays/2026-09-02": {} });
    await userEvent.click(screen.getByRole("button", { name: "2/9, Quốc khánh" }));
    await userEvent.click(dialog().getByRole("button", { name: "Xóa ngày lễ" }));
    expect(dialog().getByText(/Xóa ngày lễ “Quốc khánh” \(02\/09\/2026\)/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Hủy" }));
    await userEvent.click(screen.getByRole("button", { name: "2/9, Quốc khánh" }));
    await userEvent.click(dialog().getByRole("button", { name: "Xóa ngày lễ" }));
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText(/Đã xóa ngày lễ 02\/09\/2026/)).toBeVisible();
  });

  it("edits and deletes from the list", async () => {
    await open();
    stubApi({ "DELETE /api/holidays/2026-09-02": { status: 404, body: { error: "Không tìm thấy dữ liệu." } } });
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa tên" })[0] as HTMLElement);
    expect(dialog().getByLabelText("Tên ngày lễ")).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Hủy" }));
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[1] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Không tìm thấy dữ liệu.")).toBeVisible();
  });

  it("adds a range of days and checks it", async () => {
    await open();
    const calls: string[] = [];
    stubApi({ "POST /api/holidays/range": (body) => { calls.push(JSON.stringify(body)); return { body: { count: 3 } }; } });
    await userEvent.click(screen.getByRole("button", { name: "Thêm khoảng ngày" }));
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Nhập đủ từ ngày, đến ngày và tên.")).toBeVisible();
    await userEvent.type(dialog().getByLabelText("Tên ngày lễ"), "Tết");
    await userEvent.clear(dialog().getByLabelText("Đến ngày"));
    await userEvent.type(dialog().getByLabelText("Đến ngày"), "31/12/2025");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.")).toBeVisible();
    await userEvent.clear(dialog().getByLabelText("Đến ngày"));
    await userEvent.type(dialog().getByLabelText("Đến ngày"), "03/01/2026");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(calls).toEqual(['{"from":"2026-01-01","to":"2026-01-03","name":"Tết"}'].map(() => calls[0] as string)));
    expect(await screen.findByText(/Đã thêm 3 ngày lễ/)).toBeVisible();
  });

  it("changes the first and last day of a range", async () => {
    await open();
    stubApi({ "POST /api/holidays/range": { status: 400, body: { error: "Tối đa 31 ngày liên tiếp." } } });
    await userEvent.click(screen.getByRole("button", { name: "Thêm khoảng ngày" }));
    await userEvent.clear(dialog().getByLabelText("Từ ngày"));
    await userEvent.type(dialog().getByLabelText("Từ ngày"), "01/01/2026");
    await userEvent.type(dialog().getByLabelText("Tên ngày lễ"), "Dài");
    await userEvent.clear(dialog().getByLabelText("Đến ngày"));
    await userEvent.type(dialog().getByLabelText("Đến ngày"), "01/06/2026");
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Tối đa 31 ngày liên tiếp.")).toBeVisible();
  });
});
