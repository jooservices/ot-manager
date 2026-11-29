import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Gate } from "./Gate";

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.setItem("ot-manager:gate", "yes");
});

const closed = () => sessionStorage.clear();

describe("Gate", () => {
  it("asks first, lets the person in on Có and remembers it for the tab", async () => {
    closed();
    const { unmount } = render(<Gate><p>ứng dụng</p></Gate>);
    expect(screen.getByRole("dialog", { name: "Mài có yêu tau không" })).toBeVisible();
    expect(screen.queryByText("ứng dụng")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Có" }));
    expect(screen.getByText("ứng dụng")).toBeVisible();
    unmount();
    render(<Gate><p>ứng dụng</p></Gate>);
    expect(screen.getByText("ứng dụng")).toBeVisible();
  });

  it("keeps the application closed on Không", async () => {
    closed();
    render(<Gate><p>ứng dụng</p></Gate>);
    await userEvent.click(screen.getByRole("button", { name: "Không" }));
    expect(screen.getByText("Vậy thì không cho dùng.")).toBeVisible();
    expect(screen.queryByText("ứng dụng")).toBeNull();
    expect(screen.queryByRole("button", { name: "Có" })).toBeNull();
  });

  it("still asks and lets in when the browser keeps nothing", async () => {
    closed();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    render(<Gate><p>ứng dụng</p></Gate>);
    await userEvent.click(screen.getByRole("button", { name: "Có" }));
    expect(screen.getByText("ứng dụng")).toBeVisible();
  });
});
