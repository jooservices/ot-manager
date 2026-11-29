import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as excel from "../lib/excel";
import { FileScreen, fileColumns } from "./FileScreen";
import { BCC_COLUMNS, OT_COLUMNS, boot } from "../test/fixtures";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";
import type { Employee, Row } from "../types";

vi.mock("../lib/excel", async (original) => ({ ...(await original<typeof import("../lib/excel")>()), readSheet: vi.fn() }));

const otRow = (n: number, name: string, status = "Đã duyệt"): Row => [n, name, status, "BẢO TRÌ", 46235, 0.75, 0.875, 180, "Tăng ca theo kế hoạch đã được phê duyệt | Approved overtime", "Diễn giải", name, 46230.5, 46231.5, "Người duyệt"];
const bccRow = (code: string, name: string): Row => {
  const cells: Row = Array.from({ length: 55 }, () => "");
  cells[0] = code;
  cells[1] = name;
  cells[2] = 46235;
  cells[6] = "X";
  cells[7] = 0.32;
  cells[8] = 0.87;
  cells[11] = 4.5;
  cells[13] = 0;
  cells[54] = "BẢO TRÌ";
  return cells;
};
const withNull = (row: Row): Row => row.map((c, i) => (i === 8 ? null : c));

beforeEach(() => vi.mocked(excel.readSheet).mockResolvedValue([["a"]]));
afterEach(() => vi.unstubAllGlobals());

const rowsRoutes = (kind: "ot" | "bcc") => ({
  [`GET /api/data/${kind}`]: { body: { ids: [1, 2, 3], batchIds: [0, 0, 0], batches: [], conflicts: [], rows: kind === "ot" ? [withNull(otRow(1, "Đặng Thu Hoa")), otRow(2, "Người Lạ", "Chờ duyệt"), otRow(3, "Người Khác", "Từ chối")] : [bccRow("BTR001", "ĐẶNG THU HOA")] } },
});
const empty = () => ({ "GET /api/bootstrap": { body: boot({ files: { ot: { loaded: false, name: "", rows: 0, months: [] }, bcc: { loaded: false, name: "", rows: 0, months: [] } }, months: [] }) } });
const chooser = () => screen.getByLabelText("Chọn file Excel");
const pick = (name: string) => userEvent.upload(chooser(), new File([new Uint8Array(10)], name));
const dialog = () => within(screen.getByRole("dialog"));

describe("fileColumns", () => {
  const hoa: Employee = { id: 1, code: "BTR001", name: "Đặng Thu Hoa", deptId: 1, salary: 1, hourly: 0, oldCodes: [] };
  const people = {
    person: (r: Row) => (String(r[1]) === "Đặng Thu Hoa" ? hoa : undefined),
    hasDept: (unit: string) => unit === "BẢO TRÌ",
    addPerson: vi.fn(),
    addDept: vi.fn(),
  };
  it("adds the code of the person to the OT list", () => {
    const columns = fileColumns("ot", OT_COLUMNS, people);
    expect(columns.map((c) => c.label).slice(0, 3)).toEqual(["#", "Mã NV", "Họ và Tên"]);
    expect(columns[1]?.sort?.(otRow(1, "Đặng Thu Hoa"))).toBe("BTR001");
    expect(columns[1]?.sort?.(otRow(1, "Ai Đó"))).toBe("~");
    expect(columns[1]?.cell(otRow(1, "Ai Đó"), 1)).not.toBe("");
    expect(columns[1]?.sort?.([1])).toBe("~");
  });
  it("starts the attendance file with a running number and keeps every column of the file", () => {
    const columns = fileColumns("bcc", BCC_COLUMNS, people);
    expect(columns.map((c) => c.label).slice(0, 3)).toEqual(["#", "Mã NV", "Họ và Tên"]);
    expect(columns).toHaveLength(54 + 1);
    expect(columns[0]?.cell([], 7)).toBe("7");
  });
  it("sorts text as text and numbers as numbers, with empty cells first", () => {
    const columns = fileColumns("ot", OT_COLUMNS, people);
    const date = columns.find((c) => c.label === "Ngày đăng ký");
    expect(date?.sort?.(otRow(1, "x"))).toBe(46235);
    expect(date?.sort?.([])).toBe(-1e15);
    expect(columns.find((c) => c.label === "Lý do tăng ca")?.sort?.([])).toBe("");
    expect(date?.cell([], 1)).toBe("");
  });
});

describe("FileScreen with a file loaded", () => {
  it("shows the OT list with codes, status chips and the card of the file", async () => {
    stubApi(rowsRoutes("ot"));
    renderScreen(<FileScreen kind="ot" />);
    expect(await screen.findByText("1 DS KY OT.xls")).toBeVisible();
    expect(await screen.findByText("BTR001")).toBeVisible();
    expect(screen.getAllByText("chưa có")).toHaveLength(2);
    expect(screen.getByText("Đã duyệt", { selector: ".chip" })).toHaveClass("ok");
    expect(screen.getByText("Chờ duyệt", { selector: ".chip" })).toHaveClass("wait");
    expect(screen.getByText("Từ chối", { selector: ".chip" })).toHaveClass("bad");
    expect(screen.getAllByTitle(/Tăng ca theo kế hoạch/).length).toBeGreaterThan(0);
    expect(screen.getByText("2 dòng · 15 cột")).toBeVisible();
    expect(screen.getByRole("button", { name: /Cột \(18\/18\)/ })).toBeVisible();
  });

  it("goes to the person from a matched name", async () => {
    stubApi(rowsRoutes("ot"));
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "Đặng Thu Hoa" }));
    expect(window.location.hash).toBe("#tinh-ot-chi-tiet?emp=1");
  });

  it("filters by status, by name and by a range of dates", async () => {
    stubApi(rowsRoutes("ot"));
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.selectOptions(screen.getByLabelText("Trạng thái"), "Từ chối");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Trạng thái"), "");
    await userEvent.type(screen.getByLabelText("Ngày đăng ký từ"), "01/09/2026");
    expect(screen.getByText(/0–0 \/ 0 dòng/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Xóa bộ lọc" }));
    await userEvent.type(screen.getByLabelText("Ngày đăng ký đến"), "01/08/2026");
    expect(screen.getByText(/1–3 \/ 3 dòng/)).toBeVisible();
  });

  it("copes with rows that are short or have no date", async () => {
    stubApi({ "GET /api/data/ot": { body: { ids: [1, 2, 3], batchIds: [0, 0, 0], batches: [], conflicts: [], rows: [[1], [2, "Ai Đó", "Đã duyệt", "KHO", "", null]] } } });
    renderScreen(<FileScreen kind="ot" />);
    expect(await screen.findAllByText("chưa có")).toHaveLength(2);
    await userEvent.selectOptions(screen.getByLabelText("Trạng thái"), "Đã duyệt");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await userEvent.type(screen.getByLabelText("Ngày đăng ký từ"), "01/08/2026");
    expect(screen.getByText(/0–0 \/ 0 dòng/)).toBeVisible();
  });

  it("can be sorted by every column of either file", async () => {
    stubApi(rowsRoutes("ot"));
    const { unmount } = renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await exerciseTable("Duyệt OT");
    unmount();
    stubApi(rowsRoutes("bcc"));
    renderScreen(<FileScreen kind="bcc" />);
    await screen.findByRole("cell", { name: "ĐẶNG THU HOA" });
    await exerciseTable("Chấm công");
  }, 60_000);

  it("shows the attendance rows with only the usual columns until more are chosen", async () => {
    stubApi(rowsRoutes("bcc"));
    renderScreen(<FileScreen kind="bcc" />);
    expect(await screen.findByRole("cell", { name: "ĐẶNG THU HOA" })).toBeVisible();
    expect(screen.getByText("2 BCC.xls")).toBeVisible();
    expect(screen.queryByRole("columnheader", { name: /Đi Muộn/ })).toBeNull();
    await userEvent.selectOptions(screen.getByLabelText("Nhóm"), "BẢO TRÌ");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Ký hiệu"), "X");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("says why the rows could not be read", async () => {
    stubApi({ "GET /api/data/ot": { status: 500, body: { error: "Không đọc được hàng" } } });
    renderScreen(<FileScreen kind="ot" />);
    expect(await screen.findByText(/Không đọc được hàng/)).toBeVisible();
  });

  it("shows every row of the file, whatever its month, until a filter is chosen", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "GET /api/bootstrap": { body: boot({ months: [202610, 202611] }) } });
    renderScreen(<FileScreen kind="ot" />);
    expect(await screen.findByText("BTR001")).toBeVisible();
    expect(api.calls).toContain("GET /api/data/ot?month=0");
    expect(screen.getByText(/1–3 \/ 3 dòng/)).toBeVisible();
    expect(screen.queryByLabelText("Tháng đang xem")).toBeNull();
  });

  it("offers to add a person who is not in the list yet, in the department the row names", async () => {
    stubApi({ ...rowsRoutes("ot") });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "Thêm nhân sự Người Lạ" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Thêm nhân sự" }));
    expect(dialog.getByLabelText("Họ và Tên")).toHaveValue("Người Lạ");
    expect(dialog.getByLabelText(/^Phòng/)).toHaveDisplayValue("Phòng Bảo trì (BTR)");
    await userEvent.click(dialog.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("starts the new person in the department the unit of the row names", async () => {
    stubApi({ "GET /api/data/ot": { body: { ids: [1, 2, 3], batchIds: [0, 0, 0], batches: [], conflicts: [], rows: [otRow(1, "Người Lạ")] } }, "GET /api/bootstrap": { body: boot({ departments: [{ id: 7, key: "BTR", name: "Phòng Bảo trì", satOff: false, sunOff: true, seq: 0, ordinaryCap: 0, people: 0 }] }) } });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "Thêm nhân sự Người Lạ" }));
    expect(within(await screen.findByRole("dialog")).getByLabelText(/^Phòng/)).toHaveValue("7");
    expect(screen.queryByRole("button", { name: /Thêm phòng ban/ })).toBeNull();
  });

  it("offers to add a department the unit names but the list does not have", async () => {
    const row = otRow(1, "Đặng Thu Hoa");
    row[3] = "KẾ TOÁN";
    stubApi({ "GET /api/data/ot": { body: { ids: [1, 2, 3], batchIds: [0, 0, 0], batches: [], conflicts: [], rows: [row] } }, "GET /api/departments/suggest-key": { body: { key: "KTO" } } });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "Thêm phòng ban KẾ TOÁN" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Thêm phòng" }));
    expect(dialog.getByLabelText("Tên phòng")).toHaveValue("KẾ TOÁN");
    await waitFor(() => expect(dialog.getByLabelText(/^Key phòng/)).toHaveValue("KTO"));
    await userEvent.click(dialog.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("offers to add a person of the attendance file whose code is unknown, and knows former codes", async () => {
    stubApi({
      "GET /api/data/bcc": { body: { ids: [1, 2, 3], batchIds: [0, 0, 0], batches: [], conflicts: [], rows: [bccRow("BTR001", "ĐẶNG THU HOA"), bccRow("OLD002", "TRẦN MINH DUY"), bccRow("ZZZ999", "NGƯỜI LẠ")] } },
    });
    renderScreen(<FileScreen kind="bcc" />);
    await screen.findByRole("cell", { name: "ZZZ999" });
    expect(screen.queryByRole("button", { name: "Thêm nhân sự ĐẶNG THU HOA" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Thêm nhân sự TRẦN MINH DUY" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Thêm nhân sự NGƯỜI LẠ" }));
    expect(within(await screen.findByRole("dialog")).getByLabelText("Họ và Tên")).toHaveValue("NGƯỜI LẠ");
  });

  it("removes the rows of the last import after confirming, and keeps them when cancelled", async () => {
    const batches = [{ id: 7, name: "thang-11.xls", at: "2026-11-30T02:05:00Z", rows: 2 }];
    const api = stubApi({ ...rowsRoutes("ot"), "GET /api/data/ot": { body: { ids: [1, 2, 3], batchIds: [7, 7, 0], batches, conflicts: [], rows: [otRow(1, "Đặng Thu Hoa"), otRow(2, "Người Lạ"), otRow(3, "Người Khác")] } }, "POST /api/data/ot/undo": { body: { deleted: 2 } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Xóa lần nhập vừa rồi" }));
    await userEvent.click(dialog().getByRole("button", { name: "Hủy" }));
    expect(api.calls.some((c) => c.startsWith("POST /api/data/ot/undo"))).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Xóa lần nhập vừa rồi" }));
    expect(dialog().getByText(/Xóa 2 dòng của lần nhập file “thang-11.xls”/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/data/ot/undo"));
    expect(await screen.findByText("Đã xóa 2 dòng.")).toBeVisible();
  });

  it("marks the rows of the last import, names the import of every row and filters by it", async () => {
    const batches = [{ id: 5, name: "cu.xls", at: "2026-11-01T02:00:00Z", rows: 1 }, { id: 7, name: "moi.xls", at: "2026-11-30T02:05:00Z", rows: 2 }];
    stubApi({ ...rowsRoutes("ot"), "GET /api/data/ot": { body: { ids: [1, 2, 3], batchIds: [5, 7, 0], batches, conflicts: [], rows: [otRow(1, "Đặng Thu Hoa"), otRow(2, "Người Lạ"), otRow(3, "Người Khác")] } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    const rows = within(screen.getByRole("table", { name: "Duyệt OT" })).getAllByRole("row");
    expect(rows[1]).not.toHaveClass("fresh");
    expect(rows[2]).toHaveClass("fresh");
    expect(within(rows[2] as HTMLElement).getByText("Mới")).toBeVisible();
    expect(within(rows[3] as HTMLElement).getByText("Trước đây")).toBeVisible();
    expect(screen.getByText("Dòng của lần nhập vừa rồi")).toBeVisible();
    await userEvent.selectOptions(screen.getByLabelText("Lần nhập"), "7");
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("says when the file is the same as one imported before and sends the fingerprint", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "POST /api/files/ot": { body: { stored: false, errors: [], warnings: [], count: 0, groups: [], created: [], added: 0, existing: 0, conflicts: 0, sameAs: "thang-11.xls", sameAt: "2026-11-30T02:05:00Z" } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Nhập thêm file" }));
    await pick("copy.xlsx");
    expect(await screen.findByText("File này đã được nhập")).toBeVisible();
    expect(screen.getByText(/giống hệt file/)).toBeVisible();
    const sent = api.bodies.find((b) => b && (b as { hash?: string }).hash !== undefined) as { hash: string };
    expect(sent.hash).toMatch(/^[0-9a-f]{64}$/);
    await userEvent.click(dialog().getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("undoes a removal from the message that follows it", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "DELETE /api/data/ot/rows": { body: { deleted: 1 } }, "POST /api/data/ot/undelete": { body: { restored: 1 } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[0] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Đã xóa dòng.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/data/ot/undelete"));
    expect(await screen.findByText("Đã hoàn tác.")).toBeVisible();
  });

  it("adds every person the rows name who is not in Nhân sự yet, in the department of the row", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "POST /api/employees/bulk": { body: { created: 1, skipped: [{ name: "Người Khác", reason: "Đã có nhân sự tên này." }] } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Thêm tất cả nhân sự chưa có (2)" }));
    await waitFor(() => expect(api.bodies).toContainEqual({ items: [{ name: "Người Lạ", deptId: 1 }, { name: "Người Khác", deptId: 1 }] }));
    expect(await screen.findByText("Đã thêm 1 nhân sự; bỏ qua 1 người (Đã có nhân sự tên này.).")).toBeVisible();
  });

  it("says plainly when every person was added", async () => {
    stubApi({ ...rowsRoutes("ot"), "POST /api/employees/bulk": { body: { created: 2, skipped: [] } } });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "Thêm tất cả nhân sự chưa có (2)" }));
    expect(await screen.findByText("Đã thêm 2 nhân sự.")).toBeVisible();
  });

  it("offers the same actions in the result of an import and shows the rows that differ", async () => {
    const batches = [{ id: 7, name: "moi.xls", at: "2026-11-30T02:05:00Z", rows: 2 }];
    const offered = otRow(1, "Đặng Thu Hoa");
    stubApi({
      ...rowsRoutes("ot"),
      "GET /api/data/ot": { body: { ids: [1, 2], batchIds: [7, 7], batches, conflicts: [{ index: 0, id: 1, offered }], rows: [otRow(1, "Đặng Thu Hoa"), otRow(2, "Người Lạ")] } },
      "POST /api/files/ot": { body: { stored: true, errors: [], warnings: [], count: 2, groups: [], created: [], added: 1, existing: 0, conflicts: 1, sameAs: "", sameAt: "" } },
    });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Nhập thêm file" }));
    await pick("moi.xlsx");
    const done = within(await screen.findByRole("dialog", { name: "Đã nhập file" }));
    expect(done.getByRole("button", { name: "Thêm tất cả nhân sự chưa có (1)" })).toBeVisible();
    await userEvent.click(done.getByRole("button", { name: "Xem các dòng khác biệt" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/1–1 \/ 1 dòng/)).toBeVisible();
  });

  it("adds the missing people from the result of an import, and offers only what applies", async () => {
    const result = (conflicts: number) => ({ stored: true, errors: [], warnings: [], count: 1, groups: [], created: [], added: 1, existing: 0, conflicts, sameAs: "", sameAt: "" });
    const api = stubApi({ ...rowsRoutes("ot"), "POST /api/files/ot": { body: result(0) }, "POST /api/employees/bulk": { body: { created: 2, skipped: [] } } });
    const first = renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Nhập thêm file" }));
    await pick("moi.xlsx");
    const done = within(await screen.findByRole("dialog", { name: "Đã nhập file" }));
    expect(done.queryByRole("button", { name: "Xem các dòng khác biệt" })).toBeNull();
    await userEvent.click(done.getByRole("button", { name: "Thêm tất cả nhân sự chưa có (2)" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/employees/bulk"));
    first.unmount();
    stubApi({ "GET /api/data/ot": { body: { ids: [1], batchIds: [0], batches: [], conflicts: [{ index: 0, id: 1, offered: otRow(1, "Đặng Thu Hoa") }], rows: [otRow(1, "Đặng Thu Hoa")] } }, "POST /api/files/ot": { body: result(1) } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Nhập thêm file" }));
    await pick("khac.xlsx");
    const other = within(await screen.findByRole("dialog", { name: "Đã nhập file" }));
    expect(other.queryByRole("button", { name: /Thêm tất cả/ })).toBeNull();
    expect(other.getByRole("button", { name: "Xem các dòng khác biệt" })).toBeVisible();
  });

  it("takes the department of an attendance row from its group, and skips empty and repeated names", async () => {
    const api = stubApi({
      "GET /api/data/bcc": { body: { ids: [1, 2, 3], batchIds: [0, 0, 0], batches: [], conflicts: [], rows: [bccRow("ZZZ1", "Người Lạ"), bccRow("ZZZ1", "NGƯỜI LẠ"), bccRow("ZZZ2", "")] } },
      "POST /api/employees/bulk": { body: { created: 1, skipped: [] } },
    });
    renderScreen(<FileScreen kind="bcc" />);
    await userEvent.click(await screen.findByRole("button", { name: "Thêm tất cả nhân sự chưa có (1)" }));
    await waitFor(() => expect(api.bodies).toContainEqual({ items: [{ name: "Người Lạ", deptId: 1 }] }));
  });

  it("names a person with no department when the row names none that exists", async () => {
    const row = otRow(1, "Ai Đó");
    row[3] = "KHO LẠ";
    const api = stubApi({ "GET /api/data/ot": { body: { ids: [1], batchIds: [0], batches: [], conflicts: [], rows: [row] } }, "POST /api/employees/bulk": { body: { created: 1, skipped: [] } } });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "Thêm tất cả nhân sự chưa có (1)" }));
    await waitFor(() => expect(api.bodies).toContainEqual({ items: [{ name: "Ai Đó", deptId: 0 }] }));
  });

  it("says why a removal failed and offers nothing to undo", async () => {
    stubApi({ ...rowsRoutes("ot"), "DELETE /api/data/ot/rows": { status: 500, body: { error: "Không xóa được." } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[0] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Không xóa được.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();
    await userEvent.click(screen.getByLabelText("Chọn dòng 1"));
    await userEvent.click(screen.getByRole("button", { name: "Xóa đã chọn (1)" }));
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Không xóa được.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Hoàn tác" })).toBeNull();
  });

  it("lists every import and removes the rows of one of them", async () => {
    const batches = [{ id: 5, name: "cu.xls", at: "2026-11-01T02:00:00Z", rows: 1 }, { id: 7, name: "moi.xls", at: "2026-11-30T02:05:00Z", rows: 2 }];
    const api = stubApi({ ...rowsRoutes("ot"), "GET /api/data/ot": { body: { ids: [1, 2, 3], batchIds: [5, 7, 7], batches, conflicts: [], rows: [otRow(1, "Đặng Thu Hoa"), otRow(2, "Người Lạ"), otRow(3, "Người Khác")] } }, "DELETE /api/data/ot/batches/5": { body: { deleted: 1 } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Lịch sử nhập" }));
    const history = within(await screen.findByRole("dialog", { name: "Lịch sử nhập" }));
    expect(history.getAllByRole("row")[1]).toHaveTextContent("moi.xls");
    await userEvent.click(history.getByRole("button", { name: "Xóa lần nhập cu.xls" }));
    await userEvent.click(within(screen.getAllByRole("dialog")[1] as HTMLElement).getByRole("button", { name: "Hủy" }));
    expect(api.calls.some((c) => c.startsWith("DELETE /api/data/ot/batches"))).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Xóa lần nhập cu.xls" }));
    await userEvent.click(within(screen.getAllByRole("dialog")[1] as HTMLElement).getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(api.calls).toContain("DELETE /api/data/ot/batches/5"));
    expect(await screen.findByText("Đã xóa 1 dòng của lần nhập “cu.xls”.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Hoàn tác" })).toBeVisible();
  });

  it("says when no import was recorded and when removing one fails", async () => {
    const batches = [{ id: 5, name: "cu.xls", at: "2026-11-01T02:00:00Z", rows: 1 }];
    const api = stubApi({ ...rowsRoutes("ot"), "GET /api/data/ot": { body: { ids: [1], batchIds: [5], batches, conflicts: [], rows: [otRow(1, "Đặng Thu Hoa")] } }, "DELETE /api/data/ot/batches/5": { status: 500, body: { error: "Không xóa được." } } });
    const first = renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Lịch sử nhập" }));
    await userEvent.click(await screen.findByRole("button", { name: "Xóa lần nhập cu.xls" }));
    await userEvent.click(within(screen.getAllByRole("dialog")[1] as HTMLElement).getByRole("button", { name: "Xóa" }));
    expect(await screen.findByText("Không xóa được.")).toBeVisible();
    expect(api.calls).toContain("DELETE /api/data/ot/batches/5");
    first.unmount();
    stubApi(rowsRoutes("ot"));
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Lịch sử nhập" }));
    expect(await screen.findByText("Chưa có lần nhập nào được ghi lại.")).toBeVisible();
  });

  it("exports the rows of either file as CSV", async () => {
    const create = vi.fn(() => "blob:rows");
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    stubApi(rowsRoutes("ot"));
    const first = renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Xuất CSV" }));
    first.unmount();
    stubApi(rowsRoutes("bcc"));
    renderScreen(<FileScreen kind="bcc" />);
    await screen.findByRole("cell", { name: "ĐẶNG THU HOA" });
    await userEvent.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(create).toHaveBeenCalledTimes(2);
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it("says when the rows of a file do not add up, and how many rows a refused file had", async () => {
    vi.mocked(excel.readSheet).mockResolvedValue([["a"], [1], [2], [3], [4], [5]]);
    stubApi({ ...rowsRoutes("ot"), "POST /api/files/ot": { body: { stored: true, errors: [], warnings: [], count: 4, groups: [], created: [], added: 3, existing: 0, conflicts: 0, blank: 0, sameAs: "", sameAt: "" } } });
    const first = renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Nhập thêm file" }));
    await pick("thieu.xlsx");
    expect(await screen.findByRole("alert")).toHaveTextContent("Còn 2 dòng của file không được tính vào mục nào");
    first.unmount();
    stubApi({ ...rowsRoutes("ot"), "POST /api/files/ot": { body: { stored: false, errors: ["Dòng 2: giờ Bắt đầu không hợp lệ."], warnings: [], count: 0, groups: [], created: [], added: 0, existing: 0, conflicts: 0, blank: 0, sameAs: "", sameAt: "" } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Nhập thêm file" }));
    await pick("loi.xlsx");
    expect(await screen.findByText(/5 dòng dữ liệu,/)).toBeVisible();
    expect(screen.getByText("không dòng nào được nhập")).toBeVisible();
  });

  it("offers an Excel template of the file, with a file and without one", async () => {
    const create = vi.fn(() => "blob:template");
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    stubApi(rowsRoutes("ot"));
    const first = renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Tải file mẫu" }));
    first.unmount();
    stubApi(empty());
    renderScreen(<FileScreen kind="bcc" />);
    await userEvent.click(await screen.findByRole("button", { name: "Tải file mẫu" }));
    expect(create).toHaveBeenCalledTimes(2);
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it("deletes the selected rows after confirming", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "DELETE /api/data/ot/rows": { body: { deleted: 2 } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByLabelText("Chọn dòng 1"));
    await userEvent.click(screen.getByLabelText("Chọn dòng 2"));
    await userEvent.click(screen.getByRole("button", { name: "Xóa đã chọn (2)" }));
    expect(dialog().getByText("Xóa 2 dòng đã chọn của Duyệt OT? Thao tác này không hoàn tác.")).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(api.bodies).toContainEqual({ ids: [1, 2] }));
    expect(await screen.findByText("Đã xóa 2 dòng.")).toBeVisible();
  });

  it("deletes one row from its actions", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "DELETE /api/data/ot/rows": { body: { deleted: 1 } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[1] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Hủy" }));
    expect(api.bodies.some((b) => b && (b as { ids?: number[] }).ids)).toBe(false);
    await userEvent.click(screen.getAllByRole("button", { name: "Xóa" })[1] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Xóa" }));
    await waitFor(() => expect(api.bodies).toContainEqual({ ids: [2] }));
    expect(await screen.findByText("Đã xóa dòng.")).toBeVisible();
  });

  it("edits a row, sends the cells the way Excel keeps them and says what the server refuses", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "PUT /api/data/ot/1": {} });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[0] as HTMLElement);
    const form = dialog();
    expect(form.getByLabelText("Họ và Tên")).toHaveValue("Đặng Thu Hoa");
    expect(form.getByLabelText("Ngày đăng ký")).toHaveValue("01/08/2026");
    expect(form.queryByLabelText("#")).toBeNull();
    await userEvent.clear(form.getByLabelText("Ngày đăng ký"));
    await userEvent.type(form.getByLabelText("Ngày đăng ký"), "05082026");
    await userEvent.clear(form.getByLabelText("Kết thúc"));
    await userEvent.type(form.getByLabelText("Kết thúc"), "21:30");
    await userEvent.clear(form.getByLabelText("Số phút đăng ký"));
    await userEvent.type(form.getByLabelText("Số phút đăng ký"), "210,5");
    await userEvent.clear(form.getByLabelText("Ngày tạo: ngày"));
    await userEvent.type(form.getByLabelText("Ngày tạo: ngày"), "01082026");
    await userEvent.clear(form.getByLabelText("Ngày tạo: giờ"));
    await userEvent.type(form.getByLabelText("Ngày tạo: giờ"), "0900");
    await userEvent.click(form.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/data/ot/1"));
    const sent = (api.bodies.find((b) => b && (b as { cells?: unknown[] }).cells) as { cells: unknown[] }).cells;
    expect(sent[4]).toBe(46239);
    expect(sent[6]).toBeCloseTo(21.5 / 24);
    expect(sent[7]).toBe(210.5);
    expect(sent[11]).toBeCloseTo(46235 + 9 / 24);
    expect(sent[0]).toBe(1);
    expect(sent[8]).toBe("");
    expect(await screen.findByText("Đã lưu dòng.")).toBeVisible();
  });

  it("refuses a time that does not exist and a number that is not one, and marks the boxes", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "PUT /api/data/ot/1": {} });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[0] as HTMLElement);
    const form = dialog();
    await userEvent.clear(form.getByLabelText("Kết thúc"));
    await userEvent.type(form.getByLabelText("Kết thúc"), "2500");
    expect(form.getByLabelText("Kết thúc")).toHaveValue("25:00");
    expect(form.getByLabelText("Kết thúc")).toBeInvalid();
    await userEvent.clear(form.getByLabelText("Số phút đăng ký"));
    await userEvent.type(form.getByLabelText("Số phút đăng ký"), "abc");
    await userEvent.click(form.getByRole("button", { name: "Lưu" }));
    expect(await form.findByText(/Giá trị chưa hợp lệ: Kết thúc, Số phút đăng ký/)).toBeVisible();
    expect(api.calls).not.toContain("PUT /api/data/ot/1");
    await userEvent.clear(form.getByLabelText("Kết thúc"));
    await userEvent.type(form.getByLabelText("Kết thúc"), "2359");
    await userEvent.clear(form.getByLabelText("Số phút đăng ký"));
    await userEvent.type(form.getByLabelText("Số phút đăng ký"), "210");
    await userEvent.click(form.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/data/ot/1"));
  });

  it("offers the known choices for status and unit and the people already in the list", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "GET /api/data/ot": { body: { ids: [1, 2], batchIds: [0, 0], batches: [], conflicts: [], rows: [otRow(1, "Đặng Thu Hoa", "Lạ"), otRow(2, "Ai Đó")] } }, "PUT /api/data/ot/1": {} });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Sửa" }))[0] as HTMLElement);
    const form = dialog();
    const status = form.getByLabelText("Trạng thái");
    expect([...(status as HTMLSelectElement).options].map((o) => o.value)).toEqual(["Lạ", "Đã duyệt", "Chờ duyệt", "Từ chối"]);
    await userEvent.selectOptions(status, "Từ chối");
    const unit = form.getByLabelText("Đơn Vị") as HTMLSelectElement;
    expect([...unit.options].map((o) => o.value)).toContain("Phòng Bảo trì");
    expect(document.querySelectorAll("datalist option").length).toBeGreaterThan(0);
    await userEvent.click(form.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/data/ot/1"));
    const sent = (api.bodies.find((b) => b && (b as { cells?: unknown[] }).cells) as { cells: unknown[] }).cells;
    expect(sent[2]).toBe("Từ chối");
  });

  it("keeps the dialog open with the reason when the server refuses an edit", async () => {
    stubApi({ ...rowsRoutes("ot"), "PUT /api/data/ot/1": { status: 400, body: { error: "giờ Bắt đầu không hợp lệ." } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[0] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    expect(await dialog().findByText("giờ Bắt đầu không hợp lệ.")).toBeVisible();
  });

  it("sends an empty cell for a column a short stored row does not have", async () => {
    const api = stubApi({ ...rowsRoutes("ot"), "GET /api/data/ot": { body: { ids: [1], batchIds: [0], batches: [], conflicts: [], rows: [[]] } }, "PUT /api/data/ot/1": {} });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click((await screen.findAllByRole("button", { name: "Sửa" }))[0] as HTMLElement);
    await userEvent.click(dialog().getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/data/ot/1"));
    const sent = (api.bodies.find((b) => b && (b as { cells?: unknown[] }).cells) as { cells: unknown[] }).cells;
    expect(sent).toHaveLength(15);
    expect(sent[0]).toBe("");
  });

  it("edits only the usual columns of an attendance row", async () => {
    stubApi({ ...rowsRoutes("bcc"), "PUT /api/data/bcc/1": {} });
    renderScreen(<FileScreen kind="bcc" />);
    await screen.findByRole("cell", { name: "ĐẶNG THU HOA" });
    await userEvent.click(screen.getAllByRole("button", { name: "Sửa" })[0] as HTMLElement);
    expect(dialog().getByLabelText("TG Đến")).toHaveValue("07:41");
    expect(dialog().queryByLabelText("Đi Muộn")).toBeNull();
  });

  it("shows every cell of a row when it is clicked", async () => {
    stubApi(rowsRoutes("ot"));
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(within(screen.getByRole("table", { name: "Duyệt OT" })).getAllByRole("row")[1] as HTMLElement);
    const detail = within(await screen.findByRole("dialog", { name: "Chi tiết dòng" }));
    expect(detail.getByText("Nhập từ trước khi ứng dụng ghi lại từng lần nhập.")).toBeVisible();
    expect(detail.getByRole("table", { name: "Chi tiết dòng" })).toBeVisible();
    await userEvent.click(detail.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("names the import a clicked row came from", async () => {
    const batches = [{ id: 7, name: "moi.xls", at: "2026-11-30T02:05:00Z", rows: 1 }];
    stubApi({ ...rowsRoutes("ot"), "GET /api/data/ot": { body: { ids: [1], batchIds: [7], batches, conflicts: [], rows: [otRow(1, "Đặng Thu Hoa")] } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(within(screen.getByRole("table", { name: "Duyệt OT" })).getAllByRole("row")[1] as HTMLElement);
    expect(await screen.findByText(/Nhập từ file “moi.xls” lúc/)).toBeVisible();
  });

  it("shows no table until a file is loaded", async () => {
    stubApi(empty());
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("Kéo thả file Excel vào đây");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("replaces the file through the picker and shows the warnings", async () => {
    vi.mocked(excel.readSheet).mockResolvedValue([["a"], [1], [2], [3], [4]]);
    stubApi({ ...rowsRoutes("ot"), "POST /api/files/ot": { body: { stored: true, errors: [], warnings: ["2 tên không có trong Nhân sự: A, B."], count: 3, groups: [], created: ["Kế toán", "Kho"], added: 2, existing: 1, conflicts: 1, blank: 0, sameAs: "", sameAt: "" } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("BTR001");
    await userEvent.click(screen.getByRole("button", { name: "Nhập thêm file" }));
    await pick("moi.xlsx");
    expect(await screen.findByText("Đã nhập file")).toBeVisible();
    expect(screen.getByText("Cảnh báo (không chặn) (1)")).toBeVisible();
    expect(screen.getByText("Đã tạo 2 phòng ban mới từ cột Đơn Vị: Kế toán, Kho.")).toBeVisible();
    const tally = within(screen.getByRole("table", { name: "Kết quả nhập" }));
    expect(tally.getByText("Số dòng trong file").nextElementSibling).toHaveTextContent("4");
    expect(tally.getByText("Nhập thành công").nextElementSibling).toHaveTextContent("2");
    expect(tally.getByText("Đã có đúng như vậy, bỏ qua").nextElementSibling).toHaveTextContent("1");
    expect(screen.queryByText(/không được tính vào mục nào/)).toBeNull();
    expect(screen.getByText(/Các dòng khác dữ liệu đã có không được nhập/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("FileScreen without a file", () => {
  it("offers to choose a file or use the sample data, and says the sample was added", async () => {
    const api = stubApi({ ...empty(), "POST /api/seed/ot": {} });
    renderScreen(<FileScreen kind="ot" />);
    expect(await screen.findByText("Kéo thả file Excel vào đây")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Dùng dữ liệu mẫu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/seed/ot"));
    expect(await screen.findByText("Đã nạp dữ liệu mẫu.")).toBeVisible();
  });

  it("seeds the attendance file for the attendance screen", async () => {
    const api = stubApi({ ...empty(), "POST /api/seed/bcc": {} });
    renderScreen(<FileScreen kind="bcc" />);
    await userEvent.click(await screen.findByRole("button", { name: "Dùng dữ liệu mẫu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/seed/bcc"));
  });

  it("says when the sample data cannot be loaded", async () => {
    stubApi({ ...empty(), "POST /api/seed/ot": { status: 500, body: { error: "Không nạp được" } } });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "Dùng dữ liệu mẫu" }));
    expect(await screen.findByText("Không nạp được")).toBeVisible();
  });

  it("highlights the drop area while a file is dragged over it and takes a dropped file", async () => {
    stubApi({ ...empty(), "POST /api/files/ot": { body: { stored: true, errors: [], warnings: [], count: 1, groups: [], created: [], added: 1, existing: 0, conflicts: 0, blank: 0, sameAs: "", sameAt: "" } } });
    renderScreen(<FileScreen kind="ot" />);
    const area = (await screen.findByText("Kéo thả file Excel vào đây")).closest(".drop") as HTMLElement;
    fireEvent.dragEnter(area);
    expect(area).toHaveClass("over");
    fireEvent.dragOver(area);
    fireEvent.dragLeave(area);
    expect(area).not.toHaveClass("over");
    const file = new File([new Uint8Array(4)], "ot.xls");
    Object.defineProperty(file, "arrayBuffer", { value: () => Promise.resolve(new ArrayBuffer(4)) });
    fireEvent.drop(area, { dataTransfer: { files: [file] } });
    expect(await screen.findByText("Đã nhập file")).toBeVisible();
  });

  it("opens the picker from the button", async () => {
    stubApi(empty());
    renderScreen(<FileScreen kind="bcc" />);
    await userEvent.click(await screen.findByRole("button", { name: "Chọn file" }));
    expect(screen.getByRole("heading", { name: "Chấm công" })).toBeVisible();
  });

  it("refuses a file that is not Excel before reading it", async () => {
    stubApi(empty());
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("Kéo thả file Excel vào đây");
    fireEvent.change(chooser(), { target: { files: [new File(["a,b"], "notes.csv")] } });
    expect(await screen.findByText("Không thể xử lý file")).toBeVisible();
    expect(screen.getByText(/Chỉ nhận file Excel/)).toBeVisible();
    await userEvent.click(dialog().getByRole("button", { name: "Đóng" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does nothing when no file was chosen", async () => {
    const api = stubApi(empty());
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("Kéo thả file Excel vào đây");
    fireEvent.change(chooser(), { target: { files: [] } });
    expect(api.calls.some((c) => c.startsWith("POST"))).toBe(false);
  });

  it("shows the errors the server found and imports nothing", async () => {
    stubApi({ ...empty(), "POST /api/files/ot": { body: { stored: false, errors: ["File có 3 cột, cần đúng 14 cột."], warnings: [], count: 0, groups: [] } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("Kéo thả file Excel vào đây");
    await pick("sai.xls");
    expect(await screen.findByText("File có 3 cột, cần đúng 14 cột.")).toBeVisible();
    expect(screen.getByText(/Hệ thống không nhập một phần của file lỗi/)).toBeVisible();
  });

  it("shows the message when the server refuses the upload", async () => {
    stubApi({ ...empty(), "POST /api/files/ot": { status: 500, body: { error: "Hỏng" } } });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("Kéo thả file Excel vào đây");
    await pick("sai.xls");
    expect(await screen.findByText("Hỏng")).toBeVisible();
  });

  it("shows why a file could not be read", async () => {
    stubApi(empty());
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("Kéo thả file Excel vào đây");
    const unreadable = new File(["x"], "hong.xls");
    Object.defineProperty(unreadable, "arrayBuffer", { value: () => Promise.reject(new Error("Tệp bị hỏng")) });
    await userEvent.upload(chooser(), unreadable);
    expect(await screen.findByText("Tệp bị hỏng")).toBeVisible();
  });

  it("explains an answer that has no result", async () => {
    stubApi({ ...empty(), "POST /api/files/ot": {} });
    renderScreen(<FileScreen kind="ot" />);
    await screen.findByText("Kéo thả file Excel vào đây");
    await pick("la.xls");
    expect(await screen.findByText(/Không đọc được file. File có thể hỏng/)).toBeVisible();
  });
});

describe("FileScreen with rows a later import wanted to change", () => {
  const current = otRow(1, "Đặng Thu Hoa");
  const offered = otRow(1, "Đặng Thu Hoa");
  offered[6] = 0.9;
  const routes = () => ({
    ...rowsRoutes("ot"),
    "GET /api/data/ot": { body: { rows: [current, otRow(2, "Người Lạ")], ids: [42, 43], batchIds: [0, 0], batches: [], conflicts: [{ index: 0, id: 42, offered }] } },
    "POST /api/data/ot/42/resolve": {},
  });

  it("highlights the stored row and compares it with what the file offered", async () => {
    stubApi(routes());
    renderScreen(<FileScreen kind="ot" />);
    const compare = await screen.findByRole("button", { name: "So sánh với file đã nhập" });
    expect(compare.closest("tr")).toHaveClass("conflict");
    expect(screen.getAllByRole("button", { name: "So sánh với file đã nhập" })).toHaveLength(1);
    await userEvent.click(compare);
    const dialog = within(await screen.findByRole("dialog", { name: "Dòng khác với file đã nhập" }));
    expect(dialog.getByRole("table", { name: "Khác biệt" })).toBeVisible();
    expect(dialog.getByText("Kết thúc")).toBeVisible();
    expect(dialog.getByText("21:00")).toBeVisible();
    expect(dialog.getByText("21:36")).toBeVisible();
  });

  it("keeps the stored row or takes the file's, as the person chooses", async () => {
    const api = stubApi(routes());
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "So sánh với file đã nhập" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Giữ dòng hiện có" }));
    expect(await screen.findByText("Đã giữ dòng hiện có.")).toBeVisible();
    await userEvent.click(await screen.findByRole("button", { name: "So sánh với file đã nhập" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Dùng dòng trong file" }));
    expect(await screen.findByText("Đã dùng dòng trong file.")).toBeVisible();
    expect(api.bodies.filter((b) => b && (b as { useFile?: boolean }).useFile !== undefined)).toEqual([{ useFile: false }, { useFile: true }]);
  });

  it("says why a decision could not be saved", async () => {
    stubApi({ ...routes(), "POST /api/data/ot/42/resolve": { status: 400, body: { error: "Dòng này không có gì để quyết định." } } });
    renderScreen(<FileScreen kind="ot" />);
    await userEvent.click(await screen.findByRole("button", { name: "So sánh với file đã nhập" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Giữ dòng hiện có" }));
    expect(await screen.findByText("Dòng này không có gì để quyết định.")).toBeVisible();
  });
});
