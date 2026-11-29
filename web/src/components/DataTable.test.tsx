import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DataTable } from "./DataTable";
import { distinct, type Column, type Filter } from "../lib/tableLogic";

interface P {
  id: number;
  name: string;
  dept: string;
  n: number;
  day: string;
}
const people: P[] = Array.from({ length: 30 }, (_v, i) => ({
  id: i + 1,
  name: i === 0 ? "Đặng Thu Hoa" : `Người ${String(i + 1).padStart(2, "0")}`,
  dept: i % 2 === 0 ? "Bảo trì" : "Kho",
  n: (i + 1) * 10,
  day: `2026-07-${String((i % 28) + 1).padStart(2, "0")}`,
}));

const columns: Column<P>[] = [
  { id: "#", label: "#", value: (p) => p.id },
  { id: "name", label: "Họ và Tên", value: (p) => p.name },
  { id: "dept", label: "Phòng", value: (p) => p.dept, render: (p) => <b>{p.dept}</b> },
  { id: "n", label: "Số", align: "right", tip: "Số lượng", value: (p) => p.n, total: (rows) => rows.reduce((a, p) => a + p.n, 0) },
  { id: "note", label: "Ghi chú", value: () => "", hidden: true },
];
const filters: Filter<P>[] = [
  { id: "dept", label: "Phòng", kind: "select", options: (rows) => distinct(rows, (p) => p.dept), test: (p, v) => p.dept === v },
  { id: "day", label: "Ngày", kind: "date", get: (p) => p.day },
];

const table = (extra: Partial<Parameters<typeof DataTable<P>>[0]> = {}) =>
  render(<DataTable label="Người" rows={people} columns={columns} filters={filters} rowKey={(p) => String(p.id)} searchText={(p) => `${p.name} ${p.dept}`} pin={2} pinWidths={[56]} {...extra} />);

const bodyRows = () => within(screen.getAllByRole("rowgroup")[1] as HTMLElement).getAllByRole("row");

describe("DataTable", () => {
  it("shows the first page with a totals row for all filtered rows", () => {
    table();
    expect(bodyRows()).toHaveLength(10);
    expect(screen.getByText("1–10 / 30")).toBeVisible();
    expect(screen.getByText("Tổng")).toBeVisible();
    expect(screen.getByText("4650")).toBeVisible();
  });

  it("searches ignoring accents", async () => {
    table();
    await userEvent.type(screen.getByLabelText("Tìm trong Người"), "dang hoa");
    expect(bodyRows()).toHaveLength(1);
    expect(screen.getByText("1–1 / 1")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    expect(bodyRows()).toHaveLength(10);
  });

  it("filters by a select and by a date range", async () => {
    table();
    await userEvent.click(screen.getByRole("combobox", { name: "Phòng" }));
    await userEvent.click(await screen.findByRole("option", { name: "Kho" }));
    expect(screen.getByText("1–10 / 15")).toBeVisible();
    await userEvent.type(screen.getByLabelText("Ngày từ"), "2026-07-05");
    await userEvent.type(screen.getByLabelText("Ngày đến"), "2026-07-12");
    expect(screen.getByText(/\/ 4$/)).toBeVisible();
    await userEvent.click(screen.getByRole("combobox", { name: "Phòng" }));
    await userEvent.click(await screen.findByRole("option", { name: /tất cả/ }));
    expect(screen.getByText(/\/ 8$/)).toBeVisible();
  });

  it("sorts ascending, descending and back", async () => {
    table();
    const header = screen.getByRole("button", { name: "Số lượng" });
    await userEvent.click(header);
    expect(within(bodyRows()[0] as HTMLElement).getByText("10")).toBeVisible();
    await userEvent.click(header);
    expect(within(bodyRows()[0] as HTMLElement).getByText("300")).toBeVisible();
    await userEvent.click(header);
    expect(within(bodyRows()[0] as HTMLElement).getByText("10")).toBeVisible();
  });

  it("pages and changes the page size", async () => {
    table();
    await userEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    expect(screen.getByText("11–20 / 30")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Trang trước" }));
    expect(screen.getByText("1–10 / 30")).toBeVisible();
    await userEvent.click(screen.getByRole("combobox", { name: "Số dòng mỗi trang" }));
    await userEvent.click(await screen.findByRole("option", { name: "25" }));
    expect(screen.getByText("1–25 / 30")).toBeVisible();
  });

  it("shows and hides columns from the chooser", async () => {
    table();
    expect(screen.queryByRole("columnheader", { name: "Ghi chú" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Chọn cột hiển thị" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Ghi chú" }));
    await userEvent.keyboard("{Escape}");
    expect(await screen.findByRole("columnheader", { name: "Ghi chú" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Chọn cột hiển thị" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Ghi chú" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("columnheader", { name: "Ghi chú" })).toBeNull());
  });

  it("says when there is nothing, and when nothing matches", async () => {
    const { unmount } = table({ rows: [], empty: "Chưa có người." });
    expect(screen.getByText("Chưa có người.")).toBeVisible();
    expect(screen.getByText("0 / 0")).toBeVisible();
    unmount();
    table();
    await userEvent.type(screen.getByLabelText("Tìm trong Người"), "khong co ai");
    expect(screen.getByText("Không có dòng nào khớp bộ lọc.")).toBeVisible();
  });

  it("starts with the filters it is given and shows the toolbar", () => {
    table({ initialFilters: { dept: "Kho" }, toolbar: <button type="button">Thêm</button> });
    expect(screen.getByText("1–10 / 15")).toBeVisible();
    expect(screen.getByRole("button", { name: "Thêm" })).toBeVisible();
  });

  it("works without filters, pins or totals", () => {
    render(<DataTable label="Gọn" rows={people.slice(0, 2)} columns={[{ id: "name", label: "Tên", value: (p) => p.name }]} rowKey={(p) => String(p.id)} searchText={(p) => p.name} />);
    expect(screen.queryByText("Tổng")).toBeNull();
    expect(screen.getAllByRole("row")).toHaveLength(3);
  });
});
