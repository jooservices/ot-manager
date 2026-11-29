import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GoButton, NAV, Shell, navOf } from "./Shell";
import { boot } from "../test/fixtures";
import { renderScreen, stubApi } from "../test/helpers";
import type { ViewId } from "../lib/route";

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const open = async (view: ViewId = "duyet-ot", dirty = false, discard = vi.fn()) => {
  renderScreen(<Shell view={view} dirty={dirty} discard={discard}><p>nội dung</p></Shell>);
  await screen.findByText("nội dung");
  await screen.findByRole("combobox", { name: "Tháng đang xem" }).catch(() => undefined);
  return discard;
};
const menu = async (item: string) => {
  await userEvent.click(screen.getByRole("button", { name: "Menu ứng dụng" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: item }));
};

describe("navOf", () => {
  it("puts both calculation views under one tab", () => {
    expect(navOf("tinh-ot-chi-tiet")).toBe("tinh-ot");
    expect(navOf("nhan-su")).toBe("nhan-su");
    expect(NAV.map((n) => n.id)).toContain("quy-tac-ot");
  });
});

describe("Shell", () => {
  it("shows the navigation, the content and the footer", async () => {
    stubApi();
    await open();
    expect(screen.getByRole("tab", { name: "Duyệt OT" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("nội dung")).toBeVisible();
    expect(screen.getByText(/Made by ciu bự for Zú lép/)).toBeVisible();
  });

  it("offers the month only on the screens that depend on it", async () => {
    stubApi();
    await open("duyet-ot");
    expect(screen.getByRole("combobox", { name: "Tháng đang xem" })).toBeVisible();
  });

  it("hides the month on the other screens and when there is no data", async () => {
    stubApi();
    renderScreen(<Shell view="nhan-su" dirty={false} discard={() => undefined}><p>nội dung</p></Shell>);
    await screen.findByText("nội dung");
    expect(screen.queryByRole("combobox", { name: "Tháng đang xem" })).toBeNull();
  });

  it("hides the month selector when there are no months", async () => {
    stubApi({ "GET /api/bootstrap": { body: boot({ months: [] }) } });
    renderScreen(<Shell view="duyet-ot" dirty={false} discard={() => undefined}><p>nội dung</p></Shell>);
    await screen.findByText("nội dung");
    expect(screen.queryByRole("combobox", { name: "Tháng đang xem" })).toBeNull();
  });

  it("changes the month", async () => {
    const api = stubApi();
    await open();
    await userEvent.click(screen.getByRole("combobox", { name: "Tháng đang xem" }));
    await userEvent.click(await screen.findByRole("option", { name: "Tháng 7/2026" }));
    await waitFor(() => expect(api.calls).toContain("GET /api/calculation?month=202607"));
  });

  it("navigates to another screen", async () => {
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("tab", { name: "Nhân sự" }));
    expect(window.location.hash).toBe("#nhan-su");
  });

  it("asks before leaving unsaved changes and goes on when the user agrees", async () => {
    stubApi();
    const discard = await open("quy-tac-ot", true);
    await userEvent.click(screen.getByRole("tab", { name: "Nhân sự" }));
    expect(await screen.findByText("Có thay đổi chưa lưu")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(window.location.hash).not.toBe("#nhan-su");
    await userEvent.click(screen.getByRole("tab", { name: "Nhân sự" }));
    await userEvent.click(await screen.findByRole("button", { name: "Rời trang" }));
    expect(discard).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe("#nhan-su");
  });

  it("does not ask when staying on the same screen", async () => {
    stubApi();
    await open("quy-tac-ot", true);
    await userEvent.click(screen.getByRole("tab", { name: "Quy tắc OT" }));
    expect(screen.queryByText("Có thay đổi chưa lưu")).toBeNull();
  });

  it("warns the browser before it closes the page while there are unsaved changes", async () => {
    stubApi();
    const { unmount } = renderScreen(<Shell view="quy-tac-ot" dirty discard={() => undefined}><p>x</p></Shell>);
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    unmount();
    const after = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});

describe("Shell menu", () => {
  it("replaces the data with the sample data after confirming", async () => {
    const api = stubApi({ "POST /api/sample": {} });
    await open();
    await menu("Nạp dữ liệu mẫu");
    expect(await screen.findByText(/sẽ bị thay bằng dữ liệu mẫu/)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(api.calls).not.toContain("POST /api/sample");
    await menu("Nạp dữ liệu mẫu");
    await userEvent.click(await screen.findByRole("button", { name: "Nạp dữ liệu mẫu" }));
    await waitFor(() => expect(api.calls).toContain("POST /api/sample"));
    expect((await screen.findAllByText("Đã nạp dữ liệu mẫu.")).length).toBeGreaterThan(0);
  });

  it("says when the sample data cannot be loaded", async () => {
    stubApi({ "POST /api/sample": { status: 500, body: { error: "Không nạp được" } } });
    await open();
    await menu("Nạp dữ liệu mẫu");
    await userEvent.click(await screen.findByRole("button", { name: "Nạp dữ liệu mẫu" }));
    expect((await screen.findAllByText("Không nạp được")).length).toBeGreaterThan(0);
  });

  it("links to the backup download and closes the menu", async () => {
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Menu ứng dụng" }));
    const item = await screen.findByRole("menuitem", { name: "Sao lưu dữ liệu" });
    expect(item).toHaveAttribute("href", "/api/backup");
    item.addEventListener("click", (e) => e.preventDefault());
    await userEvent.click(item);
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Sao lưu dữ liệu" })).toBeNull());
  });

  it("closes the menu with the keyboard", async () => {
    stubApi();
    await open();
    await userEvent.click(screen.getByRole("button", { name: "Menu ứng dụng" }));
    await screen.findByRole("menuitem", { name: "Nạp dữ liệu mẫu" });
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Nạp dữ liệu mẫu" })).toBeNull());
  });

  it("restores a backup file", async () => {
    const api = stubApi({ "POST /api/restore": {} });
    await open();
    await menu("Khôi phục từ file sao lưu");
    const file = new File([new Uint8Array(8)], "sao-luu.db");
    Object.defineProperty(file, "arrayBuffer", { value: () => Promise.resolve(new ArrayBuffer(8)) });
    await userEvent.upload(screen.getByLabelText("Chọn file sao lưu"), file);
    await waitFor(() => expect(api.calls).toContain("POST /api/restore"));
    expect((await screen.findAllByText("Đã khôi phục dữ liệu từ file sao lưu.")).length).toBeGreaterThan(0);
  });

  it("says when a backup is refused, and ignores an empty choice", async () => {
    const api = stubApi({ "POST /api/restore": { status: 400, body: { error: "File sao lưu không hợp lệ." } } });
    await open();
    fireEvent.change(screen.getByLabelText("Chọn file sao lưu"), { target: { files: [] } });
    expect(api.calls).not.toContain("POST /api/restore");
    const file = new File(["x"], "xau.db");
    Object.defineProperty(file, "arrayBuffer", { value: () => Promise.resolve(new ArrayBuffer(1)) });
    await userEvent.upload(screen.getByLabelText("Chọn file sao lưu"), file);
    expect((await screen.findAllByText("File sao lưu không hợp lệ.")).length).toBeGreaterThan(0);
  });

  it("stops the application after confirming", async () => {
    const api = stubApi({ "POST /api/shutdown": {} });
    await open();
    await menu("Thoát ứng dụng");
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(api.calls).not.toContain("POST /api/shutdown");
    await menu("Thoát ứng dụng");
    await userEvent.click(screen.getByRole("button", { name: /^Thoát$/ }));
    expect(await screen.findByText("OT Manager đã dừng. Có thể đóng tab này.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(screen.queryByText("Đã thoát")).toBeNull();
  });

  it("says the application stopped even if the answer never arrives", async () => {
    stubApi({ "POST /api/shutdown": { status: 500, body: { error: "x" } } });
    await open();
    await menu("Thoát ứng dụng");
    await userEvent.click(screen.getByRole("button", { name: /^Thoát$/ }));
    expect(await screen.findByText(/đã dừng/)).toBeVisible();
  });
});

describe("GoButton", () => {
  it("links to a screen with parameters", () => {
    renderScreen(<GoButton view="nhan-su" params={{ salary: "none" }}>Đi</GoButton>);
    expect(screen.getByRole("link", { name: "Đi" })).toHaveAttribute("href", "#nhan-su?salary=none");
  });
  it("links to a screen without parameters", () => {
    renderScreen(<GoButton view="ngay-le">Lễ</GoButton>);
    expect(screen.getByRole("link", { name: "Lễ" })).toHaveAttribute("href", "#ngay-le");
  });
});
