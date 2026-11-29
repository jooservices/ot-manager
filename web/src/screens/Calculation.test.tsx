import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Calculation } from "./Calculation";
import { boot, detailRow, report, summaryRow } from "../test/fixtures";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const openSummary = async (body = report()) => {
  stubApi({ "GET /api/calculation": { body } });
  renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
  await screen.findByRole("table", { name: "Tổng hợp theo người" });
};
const openDetail = async (initial: Record<string, string> = {}, body = report()) => {
  stubApi({ "GET /api/calculation": { body } });
  renderScreen(<Calculation tab="tinh-ot-chi-tiet" initial={initial} />);
  await screen.findByRole("table", { name: "Chi tiết từng lần OT" });
};
/** The n-th row of the detail table, which opens the explanation when clicked. */
const rowOf = (n: number): HTMLElement => within(screen.getByRole("table", { name: "Chi tiết từng lần OT" })).getAllByRole("row")[n + 1] as HTMLElement;
const pick = (label: string, value: string) => userEvent.selectOptions(screen.getByLabelText(label), value);

describe("Calculation summary", () => {
  it("shows the totals, the note about the year, the findings and the table", async () => {
    await openSummary();
    expect(screen.getByText("giờ trong tháng 8/2026")).toBeVisible();
    expect(screen.getByText("375.000 đ")).toBeVisible();
    expect(screen.getByText("75.000 đ")).toBeVisible();
    expect(screen.getByText(/Lũy kế năm chỉ tính từ dữ liệu đã nạp \(từ 01\/07\/2026\), nên mốc 200 giờ\/năm/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Xuất Excel" })).toHaveAttribute("href", "/api/export?month=202608");
    expect(screen.getByRole("link", { name: "Tổng hợp theo người" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("—", { selector: "td" })).toBeVisible();
  });

  it("says which file is still missing", async () => {
    const none = { loaded: false, name: "", rows: 0, months: [] };
    const files = boot().files;
    for (const [missing, files2] of [["Duyệt OT", { ot: none, bcc: files.bcc }], ["Chấm công", { ot: files.ot, bcc: none }]] as const) {
      stubApi({ "GET /api/calculation": { body: report() }, "GET /api/bootstrap": { body: boot({ files: files2 }) } });
      const view = renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
      expect(await screen.findByText(`Chưa có file ${missing}, nên kết quả chưa đầy đủ.`)).toBeVisible();
      view.unmount();
    }
  });

  it("shows how much of the monthly cap each person has used and filters the ones close to it", async () => {
    const close = report({ summary: [summaryRow({ minutes: 1920 }), summaryRow({ employeeId: 2, name: "Trần Minh Duy", minutes: 2400 }), summaryRow({ employeeId: 3, name: "Chưa Phòng", minutes: 0 }), summaryRow({ employeeId: 4, name: "Lê Nhẹ", minutes: 300 })] });
    await openSummary(close);
    expect(screen.getByText("32,00 / 40 giờ (80%)")).toBeVisible();
    expect(screen.getByText("40,00 / 40 giờ (100%)")).toHaveClass("bad");
    expect(screen.getByText("5,00 / 40 giờ (13%)")).toHaveClass("neutral");
    const alert = screen.getByText(/người đã dùng từ 80% mốc OT tháng \(40 giờ\)/).closest(".q") as HTMLElement;
    await userEvent.click(within(alert).getByRole("button", { name: "Xem" }));
    expect(await screen.findByText(/1–2 \/ 2 dòng/)).toBeVisible();
    expect(screen.queryByText("Lê Nhẹ")).toBeNull();
  });

  it("warns when one of the two files has nothing of the month that is shown", async () => {
    const files = boot().files;
    stubApi({ "GET /api/calculation": { body: report() }, "GET /api/bootstrap": { body: boot({ files: { ot: files.ot, bcc: { ...files.bcc, months: [202607] } } }) } });
    renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
    expect(await screen.findByText(/File Chấm công chưa có dòng nào của tháng 8\/2026/)).toBeVisible();
    stubApi({ "GET /api/calculation": { body: report() }, "GET /api/bootstrap": { body: boot({ files: { ot: { ...files.ot, months: [202607] }, bcc: files.bcc } }) } });
    renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
    expect((await screen.findAllByText(/File Duyệt OT chưa có dòng nào của tháng 8\/2026/)).length).toBeGreaterThan(0);
  });

  it("exports everyone until the person filters, and then only the people that are shown", async () => {
    await openSummary();
    expect(screen.getByRole("link", { name: "Xuất Excel" })).toHaveAttribute("href", "/api/export?month=202608");
    await pick("Có OT", "yes");
    const filtered = screen.getByRole("link", { name: "Xuất Excel (đang lọc)" });
    expect(filtered).toHaveAttribute("href", "/api/export?month=202608&emp=1");
  });

  it("exports the people of the registrations that are shown on the detail tab", async () => {
    await openDetail({ kq: "paid" });
    expect(screen.getByRole("link", { name: "Xuất Excel (đang lọc)" })).toHaveAttribute("href", "/api/export?month=202608&emp=1,2");
  });

  it("highlights the people whose pay cannot be right or who need another look, and filters them", async () => {
    await openSummary(report({ summary: [summaryRow({ hourly: 0, name: "Không Lương" }), summaryRow({ employeeId: 2, name: "Gần Mốc", minutes: 2000, taxable: 0 }), summaryRow({ employeeId: 3, name: "Bình Thường", minutes: 60, taxable: 0 })] }));
    const rows = within(screen.getByRole("table", { name: "Tổng hợp theo người" })).getAllByRole("row");
    expect(rows[1]).toHaveClass("flag-bad");
    expect(within(rows[1] as HTMLElement).getByText("Chưa có lương nên chưa tính được tiền")).toHaveClass("bad");
    expect(rows[2]).toHaveClass("flag-warn");
    expect(within(rows[2] as HTMLElement).getByText("Gần mốc OT tháng")).toHaveClass("wait");
    expect(rows[3]).not.toHaveClass("flag-bad");
    expect(document.querySelector(".legend i.bad")).not.toBeNull();
    await pick("Lưu ý", "bad");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("highlights the registrations that are wrong or worth a second look, and filters them", async () => {
    await openDetail();
    const rows = within(screen.getByRole("table", { name: "Chi tiết từng lần OT" })).getAllByRole("row");
    expect(rows[1]).toHaveClass("flag-warn");
    expect(rows[2]).toHaveClass("flag-bad");
    await pick("Lưu ý", "bad");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("leaves a registration that is in order without a colour", async () => {
    await openDetail({}, report({ details: [detailRow({ note: "Đủ giờ duyệt", extra: 0, dayExcess: 0 })] }));
    expect(within(screen.getByRole("table", { name: "Chi tiết từng lần OT" })).getAllByRole("row")[1]).not.toHaveClass("flag-warn", "flag-bad");
  });

  it("lets the person choose the month of the calculation, in the page", async () => {
    const api = stubApi({ "GET /api/calculation": { body: report() } });
    renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "Tháng đang xem" }), "202607");
    await waitFor(() => expect(api.calls).toContain("GET /api/calculation?month=202607"));
  });

  it("shows no month choice while there is no month", async () => {
    stubApi({ "GET /api/calculation": { body: report() }, "GET /api/bootstrap": { body: boot({ months: [] }) } });
    renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
    await screen.findByText(/Tiền OT và tiền OT chịu thuế của từng nhân sự/);
    expect(screen.queryByRole("combobox", { name: "Tháng đang xem" })).toBeNull();
  });

  it("lists what needs a look and goes to it", async () => {
    await openSummary();
    expect(screen.getByText("Cần kiểm tra")).toBeVisible();
    const buttons = screen.getAllByRole("button", { name: "Xem" });
    await userEvent.click(buttons[0] as HTMLElement);
    expect(window.location.hash).toBe("#nhan-su?salary=none");
    await userEvent.click(buttons[1] as HTMLElement);
    expect(window.location.hash).toBe("#tinh-ot-chi-tiet?kq=nomatch");
    await userEvent.click(buttons[2] as HTMLElement);
    expect(window.location.hash).toBe("#tinh-ot-chi-tiet?late=1");
  });

  it("lists the days of presence outside hours that no registration covers", async () => {
    await openSummary();
    await userEvent.click(screen.getByRole("button", { name: "Xem danh sách" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Có mặt ngoài giờ, không đăng ký OT" }));
    expect(dialog.getByText("04/08/2026")).toBeVisible();
    expect(dialog.getByText("08:00–19:30")).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says when the list of presence is empty", async () => {
    await openSummary(report({ unregistered: [] }));
    await userEvent.click(screen.getByRole("button", { name: "Xem danh sách" }));
    expect(await screen.findByText("Không có.")).toBeVisible();
  });

  it("is calm when nothing needs a look", async () => {
    await openSummary(report({ quality: { noSalary: 0, unmatched: 0, late: 0, unregistered: 0 }, firstDay: "" }));
    expect(screen.getByText("Không có vấn đề cần kiểm tra")).toBeVisible();
    expect(screen.queryByText(/Lũy kế năm/)).toBeNull();
  });

  it("filters the people and can be sorted by every column", async () => {
    await openSummary();
    await pick("Có OT", "no");
    expect(screen.getByText(/1–2 \/ 2 dòng/)).toBeVisible();
    await pick("Có OT", "yes");
    await pick("Có giờ chịu thuế", "yes");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await pick("Có giờ chịu thuế", "");
    await pick("Có OT", "");
    await pick("Phòng", "Phòng Bảo trì");
    expect(screen.getByText(/1–2 \/ 2 dòng/)).toBeVisible();
    await pick("Phòng", "");
    await exerciseTable("Tổng hợp theo người");
  });

  it("explains the pay of a person when the row is clicked, and goes on to their registrations", async () => {
    await openSummary();
    await userEvent.click(within(screen.getByRole("table", { name: "Tổng hợp theo người" })).getAllByRole("row")[1] as HTMLElement);
    const dialog = within(await screen.findByRole("dialog", { name: "Chi tiết tính OT" }));
    expect(dialog.getByText(/Đặng Thu Hoa/)).toBeVisible();
    expect(dialog.getByRole("table", { name: "Cách tính tiền OT" })).toBeVisible();
    expect(dialog.getByRole("table", { name: "Các lần OT trong tháng" })).toBeVisible();
    expect(dialog.getByText(/Thành tiền = giờ × hệ số × lương giờ/)).toBeVisible();
    expect(dialog.getByText(/Lương giờ: .*60\.000 đ/)).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Xem từng lần OT của người này" }));
    expect(window.location.hash).toBe("#tinh-ot-chi-tiet?emp=1");
  });

  it("says when a person has no paid hours or no salary", async () => {
    await openSummary();
    await userEvent.click(within(screen.getByRole("table", { name: "Tổng hợp theo người" })).getAllByRole("row")[3] as HTMLElement);
    const dialog = within(await screen.findByRole("dialog", { name: "Chi tiết tính OT" }));
    expect(dialog.getByText("Tháng này người này không có giờ OT nào được tính tiền.")).toBeVisible();
    expect(dialog.getByText(/chưa có lương nên chưa tính được tiền/)).toBeVisible();
    expect(dialog.queryByRole("table", { name: "Các lần OT trong tháng" })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks for data when there is none", async () => {
    stubApi({ "GET /api/calculation": { body: report({ month: 0, months: [], summary: [], details: [] }) } });
    renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
    expect(await screen.findByText(/Chưa có dữ liệu để tính. Hãy chọn file Excel/)).toBeVisible();
    expect(screen.queryByRole("link", { name: "Xuất Excel" })).toBeNull();
    expect(screen.queryByRole("table")).toBeNull();
  });
});

describe("Calculation detail", () => {
  it("shows every registration of the month with its result", async () => {
    await openDetail();
    expect(screen.getAllByText("03/08/2026 · Thứ Hai")).toHaveLength(3);
    expect(screen.getAllByText("17:30–20:00").length).toBeGreaterThan(0);
    expect(screen.getByText("Đăng ký nộp sau")).toBeVisible();
    expect(screen.getAllByText("Thường").length).toBeGreaterThan(0);
    expect(screen.getByText("Nghỉ", { selector: ".chip" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Chi tiết từng lần OT" })).toHaveAttribute("aria-current", "page");
  });

  it("colours the kinds of day and explains a registration without a person but with paid time", async () => {
    await openDetail({}, report({ details: [detailRow({ types: ["holiday", "rest", "ordinary"] }), detailRow({ index: 1, employeeId: 0, code: "", name: "Ai Đó" })] }));
    expect(screen.getByText("Lễ", { selector: ".chip" })).toHaveClass("bad");
    expect(screen.getByText("Nghỉ", { selector: ".chip" })).toHaveClass("wait");
    await userEvent.click(rowOf(1));
    expect(await screen.findByText(/Tiền OT = giờ × hệ số × lương giờ \(— đ\)/)).toBeVisible();
  });

  it("shows a registration with no presence or no kinds of day", async () => {
    await openDetail({}, report({ details: [detailRow({ presentFrom: "", presentTo: "", types: [], deptName: "" })] }));
    expect(screen.getAllByText("—").length).toBeGreaterThan(1);
  });

  it("starts filtered by what the user came from", async () => {
    await openDetail({ kq: "nomatch" });
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    expect(screen.getByText(/1–3 \/ 3 dòng/)).toBeVisible();
  });

  it("starts with late registrations or one person", async () => {
    await openDetail({ late: "1" });
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("filters by every criterion", async () => {
    await openDetail();
    await pick("Kết quả", "paid");
    expect(screen.getByText(/1–2 \/ 2 dòng/)).toBeVisible();
    await pick("Kết quả", "none");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await pick("Kết quả", "less");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await pick("Kết quả", "nomatch");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await pick("Kết quả", "");
    await pick("Loại ngày", "rest");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await pick("Loại ngày", "");
    await pick("Có giờ chịu thuế", "no");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await pick("Có giờ chịu thuế", "");
    await pick("Phòng", "Phòng Bảo trì");
    expect(screen.getByText(/1–2 \/ 2 dòng/)).toBeVisible();
    await pick("Phòng", "");
    await pick("Nhân sự", "2");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await pick("Nhân sự", "");
    await pick("Nộp đăng ký", "late");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("can be sorted by every column", async () => {
    await openDetail();
    await exerciseTable("Chi tiết từng lần OT");
  });

  it("explains how a registration was calculated", async () => {
    await openDetail();
    await userEvent.click(rowOf(0));
    const dialog = within(await screen.findByRole("dialog", { name: "Chi tiết tính OT" }));
    expect(dialog.getByText("6h–22h")).toBeVisible();
    expect(dialog.getByText("22h–24h")).toBeVisible();
    expect(dialog.getByText("1,5")).toBeVisible();
    expect(dialog.getByText(/Tiền OT = giờ × hệ số × lương giờ \(60\.000 đ\)/)).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Đóng" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says when a registration has no paid time, even without a person", async () => {
    await openDetail();
    await userEvent.click(rowOf(1));
    expect(await screen.findByText("Lần OT này không có giờ nào được tính tiền.")).toBeVisible();
    expect(screen.getByText(/Có mặt —/)).toBeVisible();
  });

  it("shows no code or department for a registration without them", async () => {
    await openDetail({}, report({ details: [detailRow({ code: "", deptName: "", segments: [detailRow().segments[0] as never] })] }));
    await userEvent.click(rowOf(0));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/Đặng Thu Hoa · 03\/08\/2026/)).toBeVisible();
  });

  it("offers to add a person the name of a registration did not match", async () => {
    stubApi({ "GET /api/calculation": { body: report() }, "POST /api/employees": { body: { id: 9, code: "" } } });
    renderScreen(<Calculation tab="tinh-ot-chi-tiet" initial={{}} />);
    await screen.findByRole("table", { name: "Chi tiết từng lần OT" });
    await userEvent.click(screen.getByRole("button", { name: "Thêm nhân sự Người Lạ" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Thêm nhân sự" }));
    expect(dialog.getByLabelText("Họ và Tên")).toHaveValue("Người Lạ");
    await userEvent.click(dialog.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
