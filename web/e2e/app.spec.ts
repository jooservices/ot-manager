import { type Page, expect, test } from "@playwright/test";
import { join } from "node:path";

const samples = join(import.meta.dirname, "..", "..", "samples");

const nav = (page: Page, name: string) => page.getByRole("tab", { name }).click();

test.describe.configure({ mode: "serial" });

test("starts empty and says what to do", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Duyệt OT" })).toBeVisible();
  await expect(page.getByText("Chọn file Excel")).toBeVisible();
  await nav(page, "Tính OT");
  await expect(page.getByText("Chưa có dữ liệu. Vào Duyệt OT và Chấm công")).toBeVisible();
});

test("a department and a person can be added and get their codes", async ({ page }) => {
  await page.goto("/#phong-ban");
  await page.getByRole("button", { name: "Thêm phòng ban" }).click();
  await page.getByLabel("Tên phòng ban").fill("Phòng Bảo trì");
  await page.getByLabel("Tên phòng ban").blur();
  await expect(page.getByLabel(/Mã phòng/)).toHaveValue("BTA");
  await page.getByLabel(/Mã phòng/).fill("BTR");
  await page.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("cell", { name: "Phòng Bảo trì", exact: true })).toBeVisible();

  await page.goto("/#nhan-su");
  await page.getByRole("button", { name: "Thêm nhân sự" }).click();
  await page.getByLabel("Họ và Tên").fill("Nguyễn Văn An");
  await page.getByRole("combobox", { name: "Phòng" }).click();
  await page.getByRole("option", { name: "Phòng Bảo trì" }).click();
  await page.getByLabel("Lương tháng (đ)").fill("20000000");
  await page.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("cell", { name: "BTR001", exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "20.000.000", exact: true })).toBeVisible();
});

test("a department with people cannot be deleted and says why", async ({ page }) => {
  await page.goto("/#phong-ban");
  await page.getByRole("button", { name: "Xóa Phòng Bảo trì" }).click();
  await page.getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page.getByText(/còn nhân sự|nhân sự/).first()).toBeVisible();
});

test("the two sample files are accepted", async ({ page }) => {
  await page.goto("/#duyet-ot");
  await page.getByLabel("Chọn file Excel").setInputFiles(join(samples, "1 DS KY OT.xls"));
  await expect(page.getByRole("dialog", { name: "Đã nhập file" })).toBeVisible();
  await expect(page.getByText(/37 dòng dữ liệu/)).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
  await expect(page.getByText("1 DS KY OT.xls")).toBeVisible();

  await page.goto("/#cham-cong");
  await page.getByLabel("Chọn file Excel").setInputFiles(join(samples, "2 BCC.xls"));
  await expect(page.getByRole("dialog", { name: "Đã nhập file" })).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
  await expect(page.getByText("2 BCC.xls")).toBeVisible();
});

test("a wrong file is refused with the reason", async ({ page }) => {
  await page.goto("/#duyet-ot");
  await page.getByLabel("Chọn file Excel").setInputFiles({ name: "notes.csv", mimeType: "text/csv", buffer: Buffer.from("a,b") });
  await expect(page.getByText("Chỉ nhận file Excel")).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
  await page.getByLabel("Chọn file Excel").setInputFiles(join(samples, "2 BCC.xls"));
  await expect(page.getByRole("dialog", { name: "Không thể xử lý file" })).toBeVisible();
  await expect(page.getByText(/cần đúng 14 cột/)).toBeVisible();
});

test("the sample data gives the calculation, the detail and the export", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Menu ứng dụng" }).click();
  await page.getByRole("menuitem", { name: "Nạp dữ liệu mẫu" }).click();
  await page.getByRole("button", { name: "Nạp dữ liệu mẫu" }).click();
  await expect(page.getByText("Đã nạp dữ liệu mẫu.")).toBeVisible();

  await nav(page, "Tính OT");
  await expect(page.getByText("Tiền OT chịu thuế", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "BTR001", exact: true }).first()).toBeVisible();
  await page.getByRole("link", { name: "Đặng Thu Hoa" }).click();
  await expect(page.getByRole("tab", { name: "Chi tiết từng lần OT" })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Xem cách tính" }).first().click();
  await expect(page.getByRole("dialog", { name: "Chi tiết tính OT" })).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Xuất Excel" }).click();
  expect((await download).suggestedFilename()).toBe("Tinh-OT-2026-11.xlsx");
});

test("the month can be changed", async ({ page }) => {
  await page.goto("/#tinh-ot");
  await page.getByRole("combobox", { name: "Tháng đang xem" }).click();
  await page.getByRole("option", { name: "Tháng 7/2026" }).click();
  await expect(page.getByText("giờ trong tháng 7/2026")).toBeVisible();
});

test("rules can be changed, are validated, and leaving asks first", async ({ page }) => {
  await page.goto("/#quy-tac-ot");
  const month = page.getByLabel("Mốc OT tháng (giờ)");
  await month.fill("30");
  await page.getByRole("tab", { name: "Nhân sự" }).click();
  await expect(page.getByRole("dialog", { name: "Có thay đổi chưa lưu" })).toBeVisible();
  await page.getByRole("button", { name: "Hủy" }).click();
  await month.fill("0");
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(/Quy tắc OT không hợp lệ/)).toBeVisible();
  await month.fill("30");
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(/Đã lưu quy tắc OT/)).toBeVisible();
});

test("holidays can be added as a range and removed", async ({ page }) => {
  await page.goto("/#ngay-le");
  await page.getByRole("button", { name: "Thêm ngày lễ" }).click();
  await page.getByLabel("Tên ngày lễ").fill("Nghỉ công ty");
  await page.getByLabel("Từ ngày").fill("2026-12-24");
  await page.getByLabel(/Đến ngày/).fill("2026-12-25");
  await page.getByRole("button", { name: "Lưu" }).click();
  await page.getByLabel("Tìm trong Ngày lễ").fill("công ty");
  await expect(page.getByRole("cell", { name: "Nghỉ công ty", exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Xóa Nghỉ công ty" }).first().click();
  await page.getByRole("button", { name: "Xóa", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Nghỉ công ty", exact: true })).toHaveCount(1);
});

test("a table can be searched, sorted and paged", async ({ page }) => {
  await page.goto("/#nhan-su");
  await page.getByLabel("Tìm trong Nhân sự").fill("minh duy");
  await expect(page.getByRole("cell", { name: "Trần Minh Duy", exact: true })).toBeVisible();
  await page.getByLabel("Tìm trong Nhân sự").fill("");
  await page.getByRole("button", { name: "Lương tháng (đ)" }).click();
  await page.getByRole("combobox", { name: "Số dòng mỗi trang" }).click();
  await page.getByRole("option", { name: "25" }).click();
  await expect(page.getByText(/1–25 \/ 45/)).toBeVisible();
  await page.getByRole("button", { name: "Trang sau" }).click();
  await expect(page.getByText(/26–45 \/ 45/)).toBeVisible();
});

test("the application can be stopped from the page", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Menu ứng dụng" }).click();
  await page.getByRole("menuitem", { name: "Thoát ứng dụng" }).click();
  await page.getByRole("button", { name: "Thoát", exact: true }).click();
  await expect(page.getByText("OT Manager đã dừng")).toBeVisible();
});
