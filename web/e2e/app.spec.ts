import { type Page, expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";

const samples = join(import.meta.dirname, "..", "..", "samples");
const fixtures = join(import.meta.dirname, "fixtures");

const go = (page: Page, name: RegExp | string) => page.getByRole("link", { name }).click();
const seed = async (page: Page, ...names: string[]) => {
  await page.goto("/#du-lieu");
  await page.locator("details.advanced").evaluate((d: HTMLDetailsElement) => { d.open = true; });
  for (const name of names) {
    await page.getByRole("button", { name: `Nạp ${name} mẫu` }).click();
    await expect(page.getByText(`Đã nạp ${name} mẫu.`)).toBeVisible();
  }
};
const seedAll = (page: Page) => seed(page, "Phòng ban", "Nhân sự", "Duyệt OT", "Chấm công");
const reset = async (page: Page) => {
  await page.goto("/#du-lieu");
  await page.getByRole("button", { name: "Đặt lại dữ liệu" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.or(page.getByText("Đã đặt lại dữ liệu về ban đầu.")).waitFor();
  if (await dialog.isVisible()) await dialog.getByRole("button", { name: "Đặt lại" }).click();
  await expect(page.getByText("Đã đặt lại dữ liệu về ban đầu.")).toBeVisible();
};

test.describe.configure({ mode: "serial" });

// Every test passes the question at the door, except the one about the question itself.
test.beforeEach(async ({ page }) => page.addInitScript(() => sessionStorage.setItem("ot-manager:gate", "yes")));

test("the question at the door lets the person in on Có and keeps the application closed on Không", async ({ browser }) => {
  const closed = await (await browser.newContext()).newPage();
  await closed.goto("/");
  await expect(closed.getByRole("dialog", { name: "Mài có yêu tau không" })).toBeVisible();
  await expect(closed.getByRole("heading", { name: "Quản lý OT", level: 1 })).toHaveCount(0);
  await closed.getByRole("button", { name: "Không" }).click();
  await expect(closed.getByText("Vậy thì không cho dùng.")).toBeVisible();
  const open = await (await browser.newContext()).newPage();
  await open.goto("/");
  await open.getByRole("button", { name: "Có" }).click();
  await expect(open.getByRole("heading", { name: "Quản lý OT", level: 1 })).toBeVisible();
  await open.reload();
  await expect(open.getByRole("heading", { name: "Quản lý OT", level: 1 })).toBeVisible();
});

test("starts empty, in the layout of the design, and says what to do", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Quản lý OT", level: 1 })).toBeVisible();
  await expect(page.locator("nav .grp")).toHaveText(["Quản lý", "Thiết lập"]);
  await expect(page.getByRole("link", { name: /Duyệt OT/ })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("Kéo thả file Excel vào đây")).toBeVisible();
  await expect(page.getByText("Made by ciu bự for Zú lép")).toBeVisible();
  await expect(page.getByRole("link", { name: /Tính OT/ })).toHaveAttribute("aria-disabled", "true");
  await page.goto("/#tinh-ot");
  await expect(page.getByText(/Chưa có dữ liệu để tính/)).toBeVisible();
});

test("people need their departments, then the sample data fills each screen", async ({ page }) => {
  await page.goto("/#du-lieu");
  await page.locator("details.advanced").evaluate((d: HTMLDetailsElement) => { d.open = true; });
  await page.getByRole("button", { name: "Nạp Nhân sự mẫu" }).click();
  await expect(page.getByText("Hãy nạp phòng ban mẫu trước khi nạp nhân sự mẫu.")).toBeVisible();
  await seedAll(page);
  await page.goto("/#nhan-su");
  await expect(page.getByText("1–10 / 45")).toBeVisible();
  await page.goto("/#phong-ban");
  await expect(page.getByText("1–9 / 9")).toBeVisible();
});

test("a department and a person can be added and get their codes", async ({ page }) => {
  await reset(page);
  await page.goto("/#phong-ban");
  await page.getByRole("button", { name: "Thêm phòng" }).click();
  await page.getByLabel("Tên phòng").fill("Phòng Bảo trì");
  await expect(page.getByLabel(/^Key phòng/)).toHaveValue("BTA");
  await page.getByLabel(/^Key phòng/).fill("BTR");
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("cell", { name: "Phòng Bảo trì" })).toBeVisible();

  await page.goto("/#nhan-su");
  await page.getByRole("button", { name: "Thêm nhân sự" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Họ và Tên").fill("Nguyễn Văn An");
  await dialog.getByLabel(/^Phòng/).selectOption({ label: "Phòng Bảo trì (BTR)" });
  await dialog.getByLabel("Lương tháng (đ)").fill("20000000");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText("Đã thêm Nguyễn Văn An với mã BTR001.")).toBeVisible();
  await expect(page.getByLabel("Lương giờ của Nguyễn Văn An")).toHaveValue("100.000");
});

test("a salary typed in the table is saved", async ({ page }) => {
  await page.goto("/#nhan-su");
  const salary = page.getByLabel("Lương tháng của Nguyễn Văn An");
  await salary.fill("30.000.000");
  await salary.press("Enter");
  await expect(page.getByText("Đã lưu Nguyễn Văn An.")).toBeVisible();
  await expect(page.getByLabel("Lương giờ của Nguyễn Văn An")).toHaveValue("150.000");
});

test("a department with people cannot be deleted", async ({ page }) => {
  await page.goto("/#phong-ban");
  await expect(page.getByRole("button", { name: "Xóa", exact: true })).toBeDisabled();
  await expect(page.getByText("Còn 1 nhân sự")).toBeVisible();
});

test("the sample files and a file with date-and-time cells are accepted", async ({ page }) => {
  await reset(page);
  await page.goto("/#duyet-ot");
  await page.getByLabel("Chọn file Excel").setInputFiles(join(samples, "1 DS KY OT.xls"));
  await expect(page.getByRole("dialog", { name: "Đã nhập file" })).toBeVisible();
  const tally = page.getByRole("table", { name: "Kết quả nhập" });
  await expect(tally.getByText("Số dòng trong file").locator("xpath=following-sibling::td")).toHaveText("37");
  await expect(tally.getByText("Nhập thành công").locator("xpath=following-sibling::td")).toHaveText("37");
  await page.getByRole("button", { name: "Đóng" }).click();
  await expect(page.locator(".fileinfo b")).toBeVisible();

  await page.goto("/#cham-cong");
  await page.getByLabel("Chọn file Excel").setInputFiles(join(samples, "2 BCC.xls"));
  await expect(page.getByRole("dialog", { name: "Đã nhập file" })).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();

  await page.goto("/#duyet-ot");
  await page.getByRole("button", { name: "Nhập thêm file" }).click();
  await page.getByLabel("Chọn file Excel").setInputFiles(join(fixtures, "ds-ot-datetime.xls"));
  await expect(page.getByRole("dialog", { name: "Đã nhập file" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Kết quả nhập" }).getByText("Nhập thành công").locator("xpath=following-sibling::td")).toHaveText("2");
  await page.getByRole("button", { name: "Đóng" }).click();
});

test("a wrong file is refused with the reason", async ({ page }) => {
  await page.goto("/#duyet-ot");
  await page.getByLabel("Chọn file Excel").setInputFiles({ name: "notes.csv", mimeType: "text/csv", buffer: Buffer.from("a,b") });
  await expect(page.getByText("Chỉ nhận file Excel")).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
  await page.goto("/#cham-cong");
  await page.getByLabel("Chọn file Excel").setInputFiles(join(samples, "1 DS KY OT.xls"));
  await expect(page.getByRole("dialog", { name: "Không thể xử lý file" })).toBeVisible();
  await expect(page.getByText(/Thiếu 53 cột/)).toBeVisible();
});

test("an import adds to what is stored and marks the rows the file wanted to change", async ({ page }) => {
  await reset(page);
  await page.goto("/#duyet-ot");
  const original = join(samples, "1 DS KY OT.xls");
  await page.getByLabel("Chọn file Excel").setInputFiles(original);
  await page.getByRole("dialog", { name: "Đã nhập file" }).getByRole("button", { name: "Đóng" }).click();
  // the same file again, with the end time of the first registration changed
  const book = XLSX.read(readFileSync(original));
  const sheet = book.Sheets[book.SheetNames[0] as string] as XLSX.WorkSheet;
  (sheet["G2"] as XLSX.CellObject).v = 0.95;
  const changed = XLSX.write(book, { type: "buffer", bookType: "biff8" }) as Buffer;
  await page.getByLabel("Chọn file Excel").setInputFiles({ name: "1 DS KY OT - sua.xls", mimeType: "application/vnd.ms-excel", buffer: changed });
  const done = page.getByRole("dialog", { name: "Đã nhập file" });
  const result = done.getByRole("table", { name: "Kết quả nhập" });
  await expect(result.getByText("Nhập thành công").locator("xpath=following-sibling::td")).toHaveText("0");
  await expect(result.getByText("Đã có đúng như vậy, bỏ qua").locator("xpath=following-sibling::td")).toHaveText("36");
  await expect(result.getByText(/^Khác dữ liệu đã có/).locator("xpath=following-sibling::td")).toHaveText("1");
  await done.getByRole("button", { name: "Đóng" }).click();
  await expect(page.getByText(/37 dòng · 15 cột/)).toBeVisible();
  const compare = page.getByRole("button", { name: "So sánh với file đã nhập" });
  await expect(compare).toHaveCount(1);
  await expect(page.locator("tbody tr.conflict")).toHaveCount(1);
  await compare.click();
  const dialog = page.getByRole("dialog", { name: "Dòng khác với file đã nhập" });
  await expect(dialog.getByRole("cell", { name: "Kết thúc" })).toBeVisible();
  await dialog.getByRole("button", { name: "Dùng dòng trong file" }).click();
  await expect(page.getByText("Đã dùng dòng trong file.")).toBeVisible();
  await expect(page.locator("tbody tr.conflict")).toHaveCount(0);
});

test("rows can be edited, deleted by selection and removed with the last import", async ({ page }) => {
  await reset(page);
  await page.goto("/#duyet-ot");
  await page.getByLabel("Chọn file Excel").setInputFiles(join(samples, "1 DS KY OT.xls"));
  await page.getByRole("dialog", { name: "Đã nhập file" }).getByRole("button", { name: "Đóng" }).click();
  await expect(page.locator("tbody tr.fresh")).toHaveCount(10);
  await page.getByRole("button", { name: "Sửa" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Sửa dòng" });
  await dialog.getByLabel("Kết thúc", { exact: true }).fill("21:30");
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByText("Đã lưu dòng.")).toBeVisible();
  await page.getByRole("button", { name: "Sửa" }).first().click();
  await page.getByRole("dialog").getByLabel("Ngày đăng ký", { exact: true }).fill("99/99/2026");
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("dialog").getByText(/Ngày đăng ký không hợp lệ/)).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();
  await page.getByLabel("Chọn dòng 1", { exact: true }).check();
  await page.getByLabel("Chọn dòng 2", { exact: true }).check();
  await page.getByRole("button", { name: "Xóa đã chọn (2)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page.getByText("Đã xóa 2 dòng.")).toBeVisible();
  await expect(page.getByText(/35 dòng · 15 cột/)).toBeVisible();
  await page.getByRole("button", { name: "Xóa lần nhập vừa rồi" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page.getByText("Đã xóa 35 dòng.")).toBeVisible();
  await expect(page.getByText("Kéo thả file Excel vào đây")).toBeVisible();
});

test("the same file is not imported twice, and the calculation can be seen by department and over months", async ({ page }) => {
  await reset(page);
  await seedAll(page);
  await page.goto("/#duyet-ot");
  const original = join(samples, "1 DS KY OT.xls");
  await page.getByLabel("Chọn file Excel").setInputFiles(original);
  await page.getByRole("dialog", { name: "Đã nhập file" }).getByRole("button", { name: "Đóng" }).click();
  await page.getByLabel("Chọn file Excel").setInputFiles(original);
  const same = page.getByRole("dialog", { name: "File này đã được nhập" });
  await expect(same.getByText(/giống hệt file/)).toBeVisible();
  await same.getByRole("button", { name: "Đóng" }).click();
  await page.goto("/#tinh-ot-phong");
  await expect(page.getByRole("table", { name: "Theo phòng ban" })).toBeVisible();
  await page.getByRole("link", { name: "Nhiều tháng" }).click();
  await expect(page.getByRole("table", { name: "Nhiều tháng" }).getByRole("row").nth(1)).toBeVisible();
});

test("the theme can be switched and is remembered", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Chuyển sang giao diện sáng" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "Chuyển sang giao diện tối" }).click();
});

test("importing the OT list creates the departments it names and offers to add the people", async ({ page }) => {
  await reset(page);
  await page.goto("/#duyet-ot");
  await page.getByLabel("Chọn file Excel").setInputFiles(join(samples, "1 DS KY OT.xls"));
  const done = page.getByRole("dialog", { name: "Đã nhập file" });
  await expect(done.getByText(/Đã tạo \d+ phòng ban mới từ cột Đơn Vị/)).toBeVisible();
  await done.getByRole("button", { name: "Đóng" }).click();
  await page.getByRole("button", { name: /^Thêm nhân sự / }).first().click();
  await expect(page.getByRole("dialog", { name: "Thêm nhân sự" })).toBeVisible();
  await page.getByRole("button", { name: "Hủy" }).click();
  await page.goto("/#phong-ban");
  await expect(page.getByText(/BẢO TRÌ/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Tính OT/ })).not.toHaveAttribute("aria-disabled", "true");
  await go(page, /Nhật ký/);
  await expect(page.getByText(/Nhập file Duyệt OT “1 DS KY OT.xls”: \d+ dòng mới/).first()).toBeVisible();
  await expect(page.getByText("Thêm phòng “BẢO TRÌ” (key BTA).").first()).toBeVisible();
  await expect(page.getByText("Đặt lại dữ liệu về ban đầu.").first()).toBeVisible();
  await page.getByRole("table", { name: "Nhật ký" }).getByRole("row").nth(1).click();
  await expect(page.getByRole("dialog", { name: "Chi tiết nhật ký" })).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
});

test("the sample data gives the calculation, the detail and the export", async ({ page }) => {
  await reset(page);
  await seedAll(page);
  await go(page, /Tính OT/);
  await expect(page.getByText("Tiền OT chịu thuế", { exact: true })).toBeVisible();
  await expect(page.getByRole("cell", { name: "BTR001", exact: true }).first()).toBeVisible();
  await page.getByRole("row", { name: /Đặng Thu Hoa/ }).first().click();
  const person = page.getByRole("dialog", { name: "Chi tiết tính OT" });
  await expect(person.getByRole("table", { name: "Cách tính tiền OT" })).toBeVisible();
  await expect(person.getByText(/Thành tiền = giờ × hệ số × lương giờ/)).toBeVisible();
  await person.getByRole("button", { name: "Xem từng lần OT của người này" }).click();
  await expect(page.getByRole("link", { name: "Chi tiết từng lần OT" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("table", { name: "Chi tiết từng lần OT" }).getByRole("row").nth(1).click();
  await expect(page.getByRole("dialog", { name: "Chi tiết tính OT" }).getByRole("table", { name: "Chi tiết theo khung giờ" })).toBeVisible();
  await page.getByRole("button", { name: "Đóng" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Xuất Excel" }).click();
  expect((await download).suggestedFilename()).toBe("Tinh-OT-2026-11.xlsx");
});

test("the month can be changed", async ({ page }) => {
  await page.goto("/#tinh-ot");
  await page.getByLabel("Tháng đang xem").selectOption({ label: "Tháng 7/2026" });
  await expect(page.getByText("giờ trong tháng 7/2026")).toBeVisible();
});

test("the calculation stays open with one file and is locked when both are deleted", async ({ page }) => {
  await page.goto("/#duyet-ot");
  await page.getByRole("button", { name: "Xóa lần nhập vừa rồi" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page.getByText(/Đã xóa \d+ dòng\./)).toBeVisible();
  await expect(page.getByRole("link", { name: /Tính OT/ })).not.toHaveAttribute("aria-disabled", "true");
  await page.goto("/#cham-cong");
  await page.getByRole("button", { name: "Xóa lần nhập vừa rồi" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page.getByRole("link", { name: /Tính OT/ })).toHaveAttribute("aria-disabled", "true");
});

test("reset asks only when something changed after the sample was added", async ({ page }) => {
  await reset(page);
  await seedAll(page);
  await page.getByRole("button", { name: "Đặt lại dữ liệu" }).click();
  await expect(page.getByText("Đã đặt lại dữ liệu về ban đầu.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await seed(page, "Phòng ban");
  await page.goto("/#ngay-le");
  await page.getByRole("button", { name: "25/12" }).click();
  await page.getByLabel("Tên ngày lễ").fill("Giáng sinh");
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await page.goto("/#du-lieu");
  await page.getByRole("button", { name: "Đặt lại dữ liệu" }).click();
  await expect(page.getByRole("dialog")).toContainText("Bạn đã có thay đổi");
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();
  await expect(page.getByRole("button", { name: "Đặt lại dữ liệu" })).toBeEnabled();
});

test("every person can be selected and deleted at once", async ({ page }) => {
  await reset(page);
  await seedAll(page);
  await page.goto("/#nhan-su");
  await page.getByLabel("Chọn các dòng trong trang").check();
  await page.getByRole("button", { name: "Chọn tất cả 45 dòng đã lọc" }).click();
  await page.getByRole("button", { name: "Xóa đã chọn (45)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page.getByText("Đã xóa 45 nhân sự.")).toBeVisible();
  await expect(page.getByText(/0–0 \/ 0 dòng/)).toBeVisible();
  await page.goto("/#phong-ban");
  await page.getByLabel("Chọn các dòng trong trang").check();
  await page.getByRole("button", { name: "Xóa đã chọn (9)" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page.getByText("Đã xóa 9 phòng.")).toBeVisible();
});

test("rules can be changed, are validated, and leaving asks first", async ({ page }) => {
  await page.goto("/#quy-tac-ot");
  const month = page.getByLabel(/^Mỗi tháng/);
  await month.fill("30");
  await page.getByRole("link", { name: /Nhân sự/ }).click();
  await expect(page.getByRole("dialog", { name: "Có thay đổi chưa lưu" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Hủy" }).click();
  await month.fill("");
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText("Mọi giá trị phải là số lớn hơn 0.")).toBeVisible();
  await month.fill("30");
  await page.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(page.getByText(/Đã lưu quy tắc OT/).first()).toBeVisible();
});

test("holidays are marked on the calendar and added as a range", async ({ page }) => {
  await page.goto("/#ngay-le");
  await expect(page.getByRole("button", { name: "2/9, Quốc khánh" })).toHaveClass(/hol/);
  await page.getByRole("button", { name: "Thêm khoảng ngày" }).click();
  await page.getByLabel("Tên ngày lễ").fill("Nghỉ công ty");
  await page.getByLabel("Từ ngày", { exact: true }).fill("24/12/2026");
  await page.getByLabel("Đến ngày", { exact: true }).fill("26/12/2026");
  await page.getByRole("dialog").getByRole("button", { name: "Lưu" }).click();
  await expect(page.getByRole("button", { name: "25/12, Nghỉ công ty" })).toHaveClass(/hol/);
  await page.getByRole("button", { name: "25/12, Nghỉ công ty" }).click();
  await page.getByRole("button", { name: "Xóa ngày lễ" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Xóa" }).click();
  await expect(page.getByRole("button", { name: "25/12" })).not.toHaveClass(/hol/);
});

test("the column chooser lists every column of the file", async ({ page }) => {
  await seedAll(page);
  await page.goto("/#duyet-ot");
  await page.getByRole("button", { name: /^Cột/ }).click();
  const menu = page.getByRole("group", { name: "Chọn cột hiển thị" });
  await expect(menu.getByRole("checkbox")).toHaveCount(18);
  await menu.getByRole("checkbox").last().scrollIntoViewIfNeeded(); // the menu scrolls when it is taller than the window
  await expect(menu.getByRole("checkbox").last()).toBeInViewport();
});

test("a table can be searched, sorted and paged", async ({ page }) => {
  await seedAll(page);
  await page.goto("/#nhan-su");
  await page.getByLabel("Tìm trong Nhân sự").fill("minh duy");
  await expect(page.getByRole("cell", { name: "Trần Minh Duy", exact: true }).first()).toBeVisible();
  await page.getByLabel("Tìm trong Nhân sự").fill("");
  await page.getByRole("button", { name: "Lương tháng (đ)" }).click();
  await page.getByLabel("Số dòng mỗi trang").selectOption("25");
  await expect(page.getByText("1–25 / 45")).toBeVisible();
  await page.getByRole("button", { name: "Trang sau" }).click();
  await expect(page.getByText("26–45 / 45")).toBeVisible();
});

test("overtime without clocking waits for approval, is paid once ticked, logged, and left out of the export until then", async ({ page, request }) => {
  await reset(page);
  await seed(page, "Phòng ban", "Nhân sự");
  const columns = ((await (await request.get("/api/bootstrap")).json()) as { columns: { ot: string[] } }).columns.ot;
  const row = columns.map(() => "") as (string | number)[];
  row[1] = "Đặng Thu Hoa"; row[2] = "Đã duyệt"; row[3] = "BẢO TRÌ"; row[4] = 46328; row[5] = 18 / 24; row[6] = 21 / 24; row[7] = 180; row[14] = "x";
  const sent = await request.post("/api/files/ot", { data: { name: "khong-cham-cong.xls", hash: "e2e-noclock", rows: [columns, row] }, headers: { Origin: "http://127.0.0.1:47950" } });
  expect(sent.ok()).toBe(true);
  await page.goto("/#tinh-ot-chi-tiet");
  await page.reload(); // the file was added behind the page's back
  const box = page.getByRole("checkbox", { name: /Duyệt OT không chấm công: Đặng Thu Hoa/ });
  await expect(box).not.toBeChecked();
  await expect(page.getByText("OT không chấm công: chờ duyệt")).toBeVisible();
  await box.click();
  await expect(page.getByText("Đã duyệt OT không chấm công của Đặng Thu Hoa.")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Duyệt OT không chấm công: Đặng Thu Hoa/ })).toBeChecked();
  await expect(page.getByText("Gồm phần không chấm công đã duyệt")).toBeVisible();
  await page.goto("/#nhat-ky");
  await expect(page.getByText(/Duyệt OT không chấm công: Đặng Thu Hoa, 02\/11\/2026, 18:00–21:00/)).toBeVisible();
});

test("a question is asked now and then and the application is used again only after the right answer", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("ot-manager:quiz-minutes", "0.02"));
  const right: Record<string, string> = { "NQC là gì ?": "1 Nam Quốc Cang", "730 là gì ?": "7h30m", "Nếu lễ tân gọi bạn sẽ làm gì": "Nha sĩ yêu cầu làm cho xong", "HTNT là gì": "Hủ tiếu Nguyễn Trải" };
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("heading", { name: "Quản lý OT", level: 1 })).toBeVisible();
  const asked = (await dialog.getByRole("heading").textContent()) as string;
  const options = await dialog.getByRole("button").allTextContents();
  expect(options).toHaveLength(3);
  const wrong = options.find((o) => o !== right[asked]) as string;
  await dialog.getByRole("button", { name: wrong, exact: true }).click();
  await expect(page.getByText("Sai rồi. Chọn lại nè.")).toBeVisible();
  const next = (await dialog.getByRole("heading").textContent()) as string;
  await dialog.getByRole("button", { name: right[next] as string, exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("the application can be stopped from the page", async ({ page }) => {
  await page.goto("/#du-lieu");
  await page.getByRole("button", { name: "Thoát ứng dụng" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Thoát", exact: true }).click();
  await expect(page.getByText("OT Manager đã dừng")).toBeVisible();
});
