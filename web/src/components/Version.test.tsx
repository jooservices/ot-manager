import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Version } from "./Version";
import { renderScreen, stubApi } from "../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const newer = { current: "v0.1.0", latest: "v0.2.0", newer: true, page: "https://github.com/x/releases/v0.2.0" };

describe("Version", () => {
  it("shows the version and no button when it is the newest", async () => {
    stubApi();
    renderScreen(<Version version="v0.1.0" />, false);
    expect(screen.getByText("v0.1.0")).toBeVisible();
    await waitFor(() => expect(screen.queryByRole("button", { name: /Cập nhật/ })).toBeNull());
  });

  it("ignores an answer that arrives after the page is gone", async () => {
    stubApi({ "GET /api/update": { body: newer } });
    const { unmount } = renderScreen(<Version version="v0.1.0" />, false);
    unmount();
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

  it("stays quiet when GitHub cannot be reached", async () => {
    stubApi({ "GET /api/update": { status: 502, body: { error: "offline" } } });
    renderScreen(<Version version="v0.1.0" />, false);
    expect(screen.getByText("v0.1.0")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Cập nhật/ })).toBeNull();
  });

  it("offers the newer version, asks first and reloads once the new program answers", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...window.location, reload });
    const { calls } = stubApi({
      "GET /api/update": { body: newer },
      "POST /api/update": { body: newer },
      "GET /api/health": { body: { status: "ok", version: "v0.2.0" } },
    });
    renderScreen(<Version version="v0.1.0" />, false);
    await userEvent.click(await screen.findByRole("button", { name: "Cập nhật lên v0.2.0" }));
    expect(screen.getByText(/dữ liệu nằm trong file riêng/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Xem nội dung bản này" })).toHaveAttribute("href", newer.page);
    await userEvent.click(screen.getByRole("button", { name: "Cập nhật" }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(calls).toContain("POST /api/update");
  });

  it("can be cancelled, and has no link when the release has no page", async () => {
    stubApi({ "GET /api/update": { body: { ...newer, page: "" } } });
    renderScreen(<Version version="v0.1.0" />, false);
    await userEvent.click(await screen.findByRole("button", { name: "Cập nhật lên v0.2.0" }));
    expect(screen.queryByRole("link", { name: "Xem nội dung bản này" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(screen.queryByText(/dữ liệu nằm trong file riêng/)).toBeNull();
  });

  it("shows why an update failed and keeps the dialog open", async () => {
    stubApi({ "GET /api/update": { body: newer }, "POST /api/update": { status: 502, body: { error: "Không cập nhật được: sai checksum" } } });
    renderScreen(<Version version="v0.1.0" />, false);
    await userEvent.click(await screen.findByRole("button", { name: "Cập nhật lên v0.2.0" }));
    await userEvent.click(screen.getByRole("button", { name: "Cập nhật" }));
    expect(await screen.findByText("Không cập nhật được: sai checksum")).toBeVisible();
  });

  it("says so when the new program does not come back", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubApi({ "GET /api/update": { body: newer }, "POST /api/update": { body: newer }, "GET /api/health": { body: { status: "ok", version: "v0.1.0" } } });
    renderScreen(<Version version="v0.1.0" />, false);
    await userEvent.click(await screen.findByRole("button", { name: "Cập nhật lên v0.2.0" }));
    await userEvent.click(screen.getByRole("button", { name: "Cập nhật" }));
    await vi.advanceTimersByTimeAsync(31000);
    expect(await screen.findByText(/chưa khởi động lại/)).toBeVisible();
    vi.useRealTimers();
  });
});
