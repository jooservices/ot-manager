import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Calculation } from "./Calculation";
import { detailRow, report } from "../test/fixtures";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const openSummary = async (body = report()) => {
  stubApi({ "GET /api/calculation": { body } });
  renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
  await screen.findByRole("cell", { name: "BTR002" });
};
const openDetail = async (initial: Record<string, string> = {}, body = report()) => {
  stubApi({ "GET /api/calculation": { body } });
  renderScreen(<Calculation tab="tinh-ot-chi-tiet" initial={initial} />);
  await screen.findByRole("tab", { name: "Chi tiết từng lần OT" });
  await screen.findByRole("table", { name: "Chi tiết từng lần OT" });
};
const choose = async (label: string, option: string) => {
  await userEvent.click(screen.getByRole("combobox", { name: label }));
  await userEvent.click(await screen.findByRole("option", { name: option }));
};

describe("Calculation summary", () => {
  it("shows the totals, the note about the year and the table", async () => {
    await openSummary();
    expect(screen.getAllByText("2,50").length).toBeGreaterThan(0);
    expect(screen.getByText("375.000 đ")).toBeVisible();
    expect(screen.getByText("75.000 đ")).toBeVisible();
    expect(screen.getByText(/Lũy kế năm chỉ tính từ dữ liệu đã nạp \(từ 01\/07\/2026\)/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Đặng Thu Hoa" })).toHaveAttribute("href", "#tinh-ot-chi-tiet?emp=1");
    expect(screen.getByRole("link", { name: "Xuất Excel" })).toHaveAttribute("href", "/api/export?month=202608");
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
    const dialog = await screen.findByRole("dialog", { name: "Có mặt ngoài giờ, không đăng ký OT" });
    expect(within(dialog).getByText("04/08/2026")).toBeVisible();
    expect(within(dialog).getByText("08:00–19:30")).toBeVisible();
    await exerciseTable("Có mặt ngoài giờ");
    await userEvent.click(within(dialog).getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is calm when nothing needs a look", async () => {
    await openSummary(report({ quality: { noSalary: 0, unmatched: 0, late: 0, unregistered: 0 }, firstDay: "" }));
    expect(screen.getByText("Không có vấn đề cần kiểm tra")).toBeVisible();
    expect(screen.queryByText(/Lũy kế năm/)).toBeNull();
  });

  it("filters the people", async () => {
    await openSummary();
    await choose("Có OT", "Không");
    expect(screen.getByText("1–2 / 2")).toBeVisible();
    await choose("Có OT", "Có");
    await choose("Có giờ chịu thuế", "Có");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await choose("Có giờ chịu thuế", "Có giờ chịu thuế: tất cả");
    await choose("Có OT", "Có OT: tất cả");
    await choose("Phòng", "Phòng Bảo trì");
    expect(screen.getByText("1–2 / 2")).toBeVisible();
  });

  it("asks for data when there is none", async () => {
    stubApi({ "GET /api/calculation": { body: report({ month: 0, months: [], summary: [], details: [] }) } });
    renderScreen(<Calculation tab="tinh-ot" initial={{}} />);
    expect(await screen.findByText(/Chưa có dữ liệu. Vào Duyệt OT và Chấm công/)).toBeVisible();
    expect(screen.queryByRole("link", { name: "Xuất Excel" })).toBeNull();
  });
});

describe("Calculation tables", () => {
  it("can be sorted by every column of the summary", async () => {
    await openSummary();
    await exerciseTable("Tổng hợp theo người");
  });
  it("can be sorted by every column of the detail", async () => {
    await openDetail();
    await exerciseTable("Chi tiết từng lần OT");
  });
});

describe("Calculation detail", () => {
  it("shows every registration of the month with its result", async () => {
    await openDetail();
    expect(screen.getAllByRole("cell", { name: "03/08/2026 · Thứ hai" }).length).toBe(3);
    expect(screen.getAllByText("17:30–20:00").length).toBeGreaterThan(0);
    expect(screen.getAllByText("17:00–20:30").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Không tìm thấy nhân sự").length).toBeGreaterThan(0);
    expect(screen.getByText(/Đăng ký nộp sau/)).toBeVisible();
    expect(screen.getAllByText("Thường").length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: "Chi tiết từng lần OT" })).toHaveAttribute("aria-selected", "true");
  });

  it("starts filtered by what the user came from", async () => {
    await openDetail({ kq: "nomatch" });
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    expect(screen.getByText("1–3 / 3")).toBeVisible();
  });

  it("starts with late registrations or one person", async () => {
    await openDetail({ late: "1" });
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    await userEvent.click(screen.getByLabelText("Chọn cột hiển thị"));
  });

  it("filters by every criterion", async () => {
    await openDetail();
    await choose("Kết quả", "Được tính tiền");
    expect(screen.getByText("1–2 / 2")).toBeVisible();
    await choose("Kết quả", "Không được tính");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await choose("Kết quả", "Thực tế ít hơn giờ duyệt");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await choose("Kết quả", "Không tìm thấy nhân sự");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await choose("Kết quả", "Kết quả: tất cả");
    await choose("Loại ngày", "Nghỉ");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await choose("Loại ngày", "Loại ngày: tất cả");
    await choose("Có giờ chịu thuế", "Không");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await choose("Có giờ chịu thuế", "Có giờ chịu thuế: tất cả");
    await choose("Phòng", "Phòng Bảo trì");
    expect(screen.getByText("1–2 / 2")).toBeVisible();
    await choose("Phòng", "Phòng: tất cả");
    await choose("Nhân sự", "BTR002 · Trần Minh Duy");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await choose("Nhân sự", "Nhân sự: tất cả");
    await choose("Nộp đăng ký", "Nộp sau ngày OT");
    expect(screen.getByText("1–1 / 1")).toBeVisible();
  });

  it("explains how a registration was calculated", async () => {
    await openDetail();
    await userEvent.click(screen.getAllByRole("button", { name: "Xem cách tính" })[0] as HTMLElement);
    const dialog = await screen.findByRole("dialog", { name: "Chi tiết tính OT" });
    expect(within(dialog).getByText("6h–22h")).toBeVisible();
    expect(within(dialog).getByText("1,5")).toBeVisible();
    await exerciseTable("Chi tiết theo khung giờ");
    expect(within(dialog).getByText(/Tiền OT = giờ × hệ số × lương giờ/)).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "Đóng" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("says when a registration has no paid time", async () => {
    await openDetail();
    await userEvent.click(screen.getAllByRole("button", { name: "Xem cách tính" })[1] as HTMLElement);
    expect(await screen.findByText("Đăng ký này không có giờ được tính.")).toBeVisible();
  });

  it("copes with a registration with no recorded presence and unknown kinds", async () => {
    await openDetail({}, report({ details: [detailRow({ presentFrom: "", presentTo: "", code: "", deptName: "", types: [] })] }));
    await userEvent.click(screen.getByRole("button", { name: "Xem cách tính" }));
    expect(await screen.findByText(/Có mặt —/)).toBeVisible();
  });
});
