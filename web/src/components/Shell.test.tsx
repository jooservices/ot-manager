import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NAV_GROUPS, NEEDS_FILES as NEEDS, Shell, navOf } from "./Shell";
import { boot } from "../test/fixtures";
import { renderScreen, stubApi } from "../test/helpers";
import type { ViewId } from "../lib/route";

afterEach(() => {
  vi.unstubAllGlobals();
  window.location.hash = "";
});

const open = async (view: ViewId = "duyet-ot", dirty = false, discard = vi.fn()) => {
  renderScreen(<Shell view={view} dirty={dirty} discard={discard}><p>nội dung</p></Shell>, false);
  await screen.findByText("nội dung");
  return discard;
};

describe("navOf", () => {
  it("puts both calculation views under one entry", () => {
    expect(navOf("tinh-ot-chi-tiet")).toBe("tinh-ot");
    expect(navOf("nhan-su")).toBe("nhan-su");
    expect(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id))).toContain("du-lieu");
  });
});

describe("Shell", () => {
  it("shows the title, the sidebar with its groups, the content and the footer", async () => {
    stubApi();
    await open();
    expect(screen.getByRole("heading", { name: "Quản lý OT" })).toBeVisible();
    expect(screen.getByText("Quản lý", { selector: ".grp" })).toBeVisible();
    expect(screen.getByText("Thiết lập", { selector: ".grp" })).toBeVisible();
    expect(screen.getByRole("link", { name: /Duyệt OT/ })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /Nhân sự/ })).not.toHaveAttribute("aria-current");
    expect(screen.getByText(/Made by ciu bự for Zú lép/)).toBeVisible();
  });

  it("keeps the month out of the bar at the top", async () => {
    stubApi();
    await open("tinh-ot-chi-tiet");
    expect(screen.queryByRole("combobox", { name: "Tháng đang xem" })).toBeNull();
    expect(screen.getByRole("link", { name: /Tính OT/ })).toHaveAttribute("aria-current", "page");
  });

  it("cannot open the calculation while no file is loaded", async () => {
    const none = { loaded: false, name: "", rows: 0, months: [] };
    stubApi({ "GET /api/bootstrap": { body: boot({ files: { ot: none, bcc: none } }) } });
    await open();
    const link = await screen.findByRole("link", { name: /Tính OT/ });
    await waitFor(() => expect(link).toHaveAttribute("aria-disabled", "true"));
    expect(link).toHaveAttribute("title", "Cần có file Duyệt OT hoặc file Chấm công trước khi tính OT.");
    await userEvent.click(link);
    expect(window.location.hash).not.toBe("#tinh-ot");
    expect(screen.getByRole("link", { name: /Nhân sự/ })).not.toHaveAttribute("aria-disabled");
  });

  it("opens the calculation as soon as one file is loaded", async () => {
    const none = { loaded: false, name: "", rows: 0, months: [] };
    stubApi({ "GET /api/bootstrap": { body: boot({ files: { ot: none, bcc: boot().files.bcc } }) } });
    await open();
    await waitFor(() => expect(screen.getByRole("link", { name: /Tính OT/ })).not.toHaveAttribute("aria-disabled"));
  });

  it("opens the calculation when both files are there", async () => {
    stubApi();
    await open();
    await waitFor(() => expect(screen.getByRole("link", { name: /Tính OT/ })).not.toHaveAttribute("aria-disabled"));
    await userEvent.click(screen.getByRole("link", { name: /Tính OT/ }));
    expect(window.location.hash).toBe("#tinh-ot");
  });

  it("switches between the dark and the light theme", async () => {
    stubApi();
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Chuyển sang giao diện sáng" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getByRole("button", { name: "Chuyển sang giao diện tối" })).toHaveAttribute("title", "Giao diện tối");
    await userEvent.click(screen.getByRole("button", { name: "Chuyển sang giao diện tối" }));
    expect(screen.getByRole("button", { name: "Chuyển sang giao diện sáng" })).toHaveAttribute("title", "Giao diện sáng");
  });

  it("opens screens, the theme and the help from the keyboard", async () => {
    stubApi();
    await open();
    await waitFor(() => expect(screen.getByRole("link", { name: /Tính OT/ })).not.toHaveAttribute("aria-disabled"));
    fireEvent.keyDown(window, { code: "Digit5", altKey: true });
    expect(window.location.hash).toBe("#phong-ban");
    fireEvent.keyDown(window, { code: "Digit9", altKey: true });
    expect(window.location.hash).toBe("#nhat-ky");
    fireEvent.keyDown(window, { code: "KeyT", altKey: true });
    expect(document.documentElement.dataset.theme).toBe("light");
    fireEvent.keyDown(window, { key: "?" });
    expect(await screen.findByText("Phím tắt")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Đóng" }));
    await userEvent.click(screen.getByRole("button", { name: "Phím tắt" }));
    expect(await screen.findByRole("dialog")).toBeVisible();
  });

  it("does not open the calculation by key while no file is loaded, and asks before leaving unsaved changes", async () => {
    const none = { loaded: false, name: "", rows: 0, months: [] };
    stubApi({ "GET /api/bootstrap": { body: boot({ files: { ot: none, bcc: none } }) } });
    await open("quy-tac-ot", true);
    fireEvent.keyDown(window, { code: "Digit3", altKey: true });
    expect((await screen.findAllByRole("status"))[0]).toHaveTextContent(NEEDS);
    fireEvent.keyDown(window, { code: "Digit5", altKey: true });
    expect(await screen.findByText("Có thay đổi chưa lưu")).toBeVisible();
    fireEvent.keyDown(window, { code: "Digit8", altKey: true });
    expect(window.location.hash).not.toBe("#nhan-su");
    fireEvent.keyDown(window, { code: "Digit0", altKey: true });
  });

  it("asks before leaving unsaved changes and goes on when the user agrees", async () => {
    stubApi();
    const discard = await open("quy-tac-ot", true);
    await userEvent.click(screen.getByRole("link", { name: /Nhân sự/ }));
    expect(await screen.findByText("Có thay đổi chưa lưu")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(window.location.hash).not.toBe("#nhan-su");
    await userEvent.click(screen.getByRole("link", { name: /Nhân sự/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Rời trang" }));
    expect(discard).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe("#nhan-su");
  });

  it("does not ask when staying on the same screen or when nothing changed", async () => {
    stubApi();
    await open("quy-tac-ot", true);
    await userEvent.click(screen.getByRole("link", { name: /Quy tắc OT/ }));
    expect(screen.queryByText("Có thay đổi chưa lưu")).toBeNull();
  });

  it("warns the browser before it closes the page while there are unsaved changes", async () => {
    stubApi();
    const { unmount } = renderScreen(<Shell view="quy-tac-ot" dirty discard={() => undefined}><p>x</p></Shell>, false);
    const event = new Event("beforeunload", { cancelable: true });
    fireEvent(window, event);
    expect(event.defaultPrevented).toBe(true);
    unmount();
    const after = new Event("beforeunload", { cancelable: true });
    fireEvent(window, after);
    expect(after.defaultPrevented).toBe(false);
  });
});
