import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Head, IconButton, Table } from "./Table";
import { type Col, type Filter, forgetTables, uniq } from "../lib/tableLogic";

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
const cols: Col<P>[] = [
  { label: "#", cls: "num", cell: (_p, n) => String(n) },
  { label: "Họ và Tên", sort: (p) => p.name, cell: (p) => p.name },
  { label: "Phòng", sort: (p) => p.dept, cell: (p) => <b>{p.dept}</b> },
  { label: "Số", cls: "num", tip: "Số lượng", sort: (p) => p.n, cell: (p) => p.n, total: (rows) => rows.reduce((a, p) => a + p.n, 0), note: "tổng" },
  { label: "Ghi chú", cell: () => "x" },
];
const filters: Filter<P>[] = [
  { label: "Phòng", options: () => uniq(people, (p) => p.dept), test: (p, v) => p.dept === v },
  { label: "Ngày", type: "date", get: (p) => p.day },
];

beforeEach(forgetTables);

const show = (extra: Partial<Parameters<typeof Table<P>>[0]> = {}) =>
  render(<Table<P> id="t" label="Người" cols={cols} rows={people} rowKey={(p) => String(p.id)} text={(p) => `${p.name} ${p.dept}`} filters={filters} pin={2} {...extra} />);
const body = () => [...screen.getByRole("table", { name: "Người" }).querySelectorAll("tbody tr")] as HTMLElement[];

describe("Table", () => {
  it("shows the first page and a totals row of all filtered rows", () => {
    show();
    expect(body()).toHaveLength(10);
    expect(screen.getByText(/1–10 \/ 30 dòng/)).toBeVisible();
    expect(screen.queryByText("30 dòng")).toBeNull();
    expect(screen.getByText("Tổng")).toBeVisible();
    expect(screen.getByText("4650")).toBeVisible();
  });

  it("searches ignoring accents and clears the filters", async () => {
    show();
    await userEvent.type(screen.getByLabelText("Tìm trong Người"), "dang hoa");
    expect(body()).toHaveLength(1);
    expect(screen.getByText(/1–1 \/ 1 dòng \(lọc từ 30\)/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    expect(body()).toHaveLength(10);
  });

  it("filters by a select and by a date range", async () => {
    show();
    await userEvent.selectOptions(screen.getByLabelText("Phòng"), "Kho");
    expect(screen.getByText(/1–10 \/ 15 dòng/)).toBeVisible();
    await userEvent.type(screen.getByLabelText("Ngày từ"), "05/07/2026");
    await userEvent.type(screen.getByLabelText("Ngày đến"), "12/07/2026");
    expect(screen.getByText(new RegExp("/ 4 dòng"))).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Phòng"), "");
    expect(screen.getByText(new RegExp("/ 8 dòng"))).toBeVisible();
  });

  it("sorts ascending, descending and back, and shows the direction", async () => {
    show();
    const header = screen.getByRole("button", { name: "Số" });
    await userEvent.click(header);
    expect(within(body()[0] as HTMLElement).getByText("10")).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Số" })).toHaveAttribute("aria-sort", "ascending");
    await userEvent.click(header);
    expect(within(body()[0] as HTMLElement).getByText("300")).toBeVisible();
    expect(screen.getByRole("columnheader", { name: "Số" })).toHaveAttribute("aria-sort", "descending");
    await userEvent.click(header);
    expect(screen.getByRole("columnheader", { name: "Số" })).not.toHaveAttribute("aria-sort");
  });

  it("pages and changes the page size", async () => {
    show();
    await userEvent.click(screen.getByRole("button", { name: "Trang sau" }));
    expect(screen.getByText(/11–20 \/ 30 dòng/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Trang trước" }));
    expect(screen.getByText(/1–10 \/ 30 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Số dòng mỗi trang"), "25");
    expect(screen.getByText(/1–25 \/ 30 dòng/)).toBeVisible();
  });

  it("chooses the columns and puts them back", async () => {
    show({ chooser: true, hidden: ["Ghi chú"] });
    expect(screen.getByRole("button", { name: /Cột \(4\/5\)/ })).toBeVisible();
    expect(screen.queryByRole("columnheader", { name: "Ghi chú" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Cột/ }));
    expect(screen.getByRole("checkbox", { name: /^#/ })).toBeDisabled();
    expect(screen.getByText("(tổng)")).toBeVisible();
    await userEvent.click(screen.getByRole("checkbox", { name: /Ghi chú/ }));
    expect(screen.getByRole("columnheader", { name: "Ghi chú" })).toBeVisible();
    await userEvent.click(screen.getByRole("checkbox", { name: /Ghi chú/ }));
    expect(screen.queryByRole("columnheader", { name: "Ghi chú" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Tất cả" }));
    expect(screen.getByRole("columnheader", { name: "Ghi chú" })).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Mặc định" }));
    expect(screen.queryByRole("columnheader", { name: "Ghi chú" })).toBeNull();
    await userEvent.click(document.body);
    expect(screen.queryByRole("group", { name: "Chọn cột hiển thị" })).toBeNull();
  });

  it("closes the chooser from its own button and keeps it open on a click inside", async () => {
    show({ chooser: true });
    const button = screen.getByRole("button", { name: /^Cột/ });
    await userEvent.click(button);
    await userEvent.click(screen.getByRole("group", { name: "Chọn cột hiển thị" }));
    expect(screen.getByRole("group", { name: "Chọn cột hiển thị" })).toBeVisible();
    await userEvent.click(button);
    expect(screen.queryByRole("group", { name: "Chọn cột hiển thị" })).toBeNull();
  });

  it("says when there is nothing and shows the toolbar", async () => {
    show({ rows: [], toolbar: <button type="button">Thêm</button> });
    expect(screen.getByText("Không có dòng nào.")).toBeVisible();
    expect(screen.getByText(/0–0 \/ 0 dòng/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Thêm" })).toBeVisible();
  });

  it("remembers its search when it is shown again", async () => {
    const first = show();
    await userEvent.type(screen.getByLabelText("Tìm trong Người"), "Người 02");
    first.unmount();
    show();
    expect(screen.getByLabelText("Tìm trong Người")).toHaveValue("Người 02");
  });

  it("works without filters or totals and marks rows", () => {
    render(<Table<P> id="plain" label="Gọn" cols={[{ label: "Tên", sort: (p) => p.name, cell: (p) => p.name }]} rows={people.slice(0, 2)} rowKey={(p) => String(p.id)} text={(p) => p.name} rowClass={(p) => (p.id === 1 ? "orphan" : "")} />);
    expect(screen.queryByText("Tổng")).toBeNull();
    expect(screen.queryByText("Bộ lọc")).toBeNull();
    expect(screen.getAllByRole("row")[1]).toHaveClass("orphan");
    expect(screen.getAllByRole("row")[2]).not.toHaveClass("orphan");
  });

  it("selects rows, the rows of the page, and then every filtered row", async () => {
    const onChange = vi.fn();
    const selected = new Set<string>(["1"]);
    show({ select: { selected, onChange } });
    await userEvent.click(screen.getByLabelText("Chọn dòng 2"));
    expect(onChange).toHaveBeenLastCalledWith(new Set(["1", "2"]));
    await userEvent.click(screen.getByLabelText("Chọn dòng 1"));
    expect(onChange).toHaveBeenLastCalledWith(new Set());
    await userEvent.click(screen.getByLabelText("Chọn các dòng trong trang"));
    expect(onChange.mock.lastCall?.[0].size).toBe(10);
  });

  it("offers to select every filtered row once the page is selected, and to let go of them", async () => {
    const onChange = vi.fn();
    const page = new Set(people.slice(0, 10).map((p) => String(p.id)));
    const view = show({ select: { selected: page, onChange } });
    expect(screen.getByText(/Đã chọn 10 dòng trong trang này/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Chọn tất cả 30 dòng đã lọc" }));
    expect(onChange.mock.lastCall?.[0].size).toBe(30);
    view.unmount();
    const every = new Set(people.map((p) => String(p.id)));
    show({ select: { selected: every, onChange } });
    expect(screen.getByText(/Đã chọn tất cả 30 dòng đã lọc/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Bỏ chọn" }));
    expect(onChange).toHaveBeenLastCalledWith(new Set());
  });

  it("unselects the page when every row of it is selected", async () => {
    const onChange = vi.fn();
    show({ select: { selected: new Set(people.slice(0, 10).map((p) => String(p.id))), onChange } });
    expect(screen.getByLabelText("Chọn các dòng trong trang")).toBeChecked();
    await userEvent.click(screen.getByLabelText("Chọn các dòng trong trang"));
    expect(onChange).toHaveBeenLastCalledWith(new Set());
  });
});

describe("exporting a table", () => {
  it("saves the filtered rows and the shown columns that know their text as a CSV file", async () => {
    const create = vi.fn(() => "blob:t");
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const exportable: Col<P>[] = cols.map((c, i) => (i === 1 ? { ...c, text: (p: P) => p.name } : c));
    show({ exportName: "nguoi", cols: exportable });
    await userEvent.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(create).toHaveBeenCalledTimes(1);
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it("has no export button unless asked", () => {
    show();
    expect(screen.queryByRole("button", { name: "Xuất CSV" })).toBeNull();
  });
});

describe("Head and IconButton", () => {
  it("shows the title and its description", () => {
    render(<Head title="Nhân sự" sub="Mô tả" />);
    expect(screen.getByRole("heading", { name: "Nhân sự" })).toBeVisible();
    expect(screen.getByText("Mô tả")).toBeVisible();
  });
  it("is a labelled button, optionally dangerous or disabled", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<IconButton label="Xóa" icon="del" danger onClick={onClick} />);
    await userEvent.click(screen.getByRole("button", { name: "Xóa" }));
    expect(onClick).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Xóa" })).toHaveClass("danger");
    rerender(<IconButton label="Sửa" icon="edit" disabled onClick={onClick} />);
    expect(screen.getByRole("button", { name: "Sửa" })).toBeDisabled();
  });

  describe("clicking a row", () => {
    it("opens the row when it is clicked or Enter is pressed on it, but not when a control inside is used", async () => {
      const open = vi.fn();
      const withControl: Col<P>[] = [...cols, { label: "Mở", cell: (p) => <button type="button">Mở {p.id}</button> }];
      show({ onRowClick: open, cols: withControl });
      const first = body()[0] as HTMLElement;
      await userEvent.click(within(first).getByText("Đặng Thu Hoa"));
      expect(open).toHaveBeenCalledTimes(1);
      expect(open).toHaveBeenLastCalledWith(people[0]);
      await userEvent.click(within(first).getByRole("button", { name: "Mở 1" }));
      expect(open).toHaveBeenCalledTimes(1);
      first.focus();
      await userEvent.keyboard("{Enter}");
      expect(open).toHaveBeenCalledTimes(2);
      within(first).getByRole("button", { name: "Mở 1" }).focus();
      await userEvent.keyboard("{Enter}");
      expect(open).toHaveBeenCalledTimes(2);
      await userEvent.keyboard("a");
      expect(open).toHaveBeenCalledTimes(2);
      expect(first).toHaveClass("click");
    });

    it("leaves rows alone when nothing is to open", () => {
      show();
      expect(body()[0]).not.toHaveClass("click");
      expect(body()[0]).not.toHaveAttribute("tabindex");
    });
  });
});
