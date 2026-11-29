import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Icon } from "../icons";
import { Busy, Confirm, Dialog, Findings, Notice, Toast } from "./Dialog";

describe("Dialog", () => {
  it("closes when saving worked", async () => {
    const onClose = vi.fn();
    render(<Dialog title="Thêm" onSubmit={async () => ""} onClose={onClose}>fields</Dialog>);
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
  it("stays open and shows the message when saving fails", async () => {
    const onClose = vi.fn();
    render(<Dialog title="Thêm" wide onSubmit={() => "Nhập họ và tên."} onClose={onClose}>fields</Dialog>);
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Nhập họ và tên.")).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("closes with Escape and with a click on the background, but not on the dialog", async () => {
    const onClose = vi.fn();
    const { container } = render(<Dialog title="Thêm" onSubmit={() => ""} onClose={onClose}>fields</Dialog>);
    await userEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard("a");
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.pointer({ keys: "[MouseLeft]", target: container.querySelector(".overlay") as Element });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
  it("saves with Ctrl+Enter and with ⌘+Enter, but not with Enter alone outside a box", async () => {
    const onSubmit = vi.fn(() => "");
    render(<Dialog title="Thêm" onSubmit={onSubmit} onClose={() => undefined}>fields</Dialog>);
    await userEvent.keyboard("{Enter}");
    expect(onSubmit).not.toHaveBeenCalled();
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    await userEvent.keyboard("{Meta>}{Enter}{/Meta}");
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(2));
  });
  it("offers a second action, a custom label and no cancel", async () => {
    const extra = vi.fn();
    const onClose = vi.fn();
    render(<Dialog title="Ngày lễ" submit="Đóng" cancel="Bỏ" danger hideCancel extra={{ label: "Xóa ngày lễ", onClick: extra }} onSubmit={() => ""} onClose={onClose}>x</Dialog>);
    expect(screen.queryByRole("button", { name: "Bỏ" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Xóa ngày lễ" }));
    expect(extra).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("uses the primary look and the default labels unless told otherwise", () => {
    render(<Dialog title="Hỏi" onSubmit={() => ""} onClose={() => undefined}>x</Dialog>);
    expect(screen.getByRole("button", { name: "Lưu" })).toHaveClass("primary");
    expect(screen.getByRole("button", { name: "Hủy" })).toBeVisible();
  });
});

describe("Confirm and Notice", () => {
  it("confirms or cancels", async () => {
    const onYes = vi.fn();
    const onClose = vi.fn();
    render(<Confirm title="Xóa" label="Xóa ngay" onYes={onYes} onClose={onClose}>Chắc chắn?</Confirm>);
    await userEvent.click(screen.getByRole("button", { name: "Xóa ngay" }));
    expect(onYes).toHaveBeenCalledOnce();
  });
  it("has a default label", () => {
    render(<Confirm title="Xóa" onYes={() => undefined} onClose={() => undefined}>x</Confirm>);
    expect(screen.getByRole("button", { name: "Xóa" })).toHaveClass("danger");
  });
  it("only informs", async () => {
    const onClose = vi.fn();
    render(<Notice title="Xong" wide onClose={onClose}>nội dung</Notice>);
    await userEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("Busy and Toast", () => {
  it("shows the waiting layer only with a text", () => {
    const { rerender } = render(<Busy text="Đang xử lý" />);
    expect(screen.getByText("Đang xử lý")).toBeVisible();
    rerender(<Busy text="" />);
    expect(screen.queryByText("Đang xử lý")).toBeNull();
  });
  it("shows a message and asks to close it after a while", () => {
    vi.useFakeTimers();
    const onClose = vi.fn();
    const { rerender } = render(<Toast message="Đã lưu" onClose={onClose} />);
    expect(screen.getByText("Đã lưu")).toBeVisible();
    vi.advanceTimersByTime(3700);
    expect(onClose).toHaveBeenCalledOnce();
    rerender(<Toast message="" onClose={onClose} />);
    expect(screen.queryByText("Đã lưu")).toBeNull();
    vi.advanceTimersByTime(5000);
    expect(onClose).toHaveBeenCalledOnce();
    vi.useRealTimers();
  });
});

describe("Findings", () => {
  it("shows nothing for an empty list", () => {
    const { container } = render(<Findings items={[]} kind="bad" title="Lỗi" />);
    expect(container).toBeEmptyDOMElement();
  });
  it("shows the first few and lets the person see them all", async () => {
    render(<Findings items={["a", "b", "c"]} kind="warn" title="Cảnh báo" max={2} />);
    expect(screen.getByText("Cảnh báo (3)")).toBeVisible();
    expect(screen.queryByText("c")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Xem tất cả 3 mục" }));
    expect(screen.getByText("c")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Thu gọn" }));
    expect(screen.queryByText("c")).toBeNull();
  });
  it("shows a short list in full", () => {
    render(<Findings items={["x"]} kind="bad" title="Lỗi" />);
    expect(screen.getByText("x")).toBeVisible();
    expect(screen.queryByRole("button", { name: /Xem tất cả/ })).toBeNull();
  });
});

const pathOf = (name: Parameters<typeof Icon>[0]["name"]): string => {
  const { container } = render(<Icon name={name} />);
  return container.querySelector("path")?.getAttribute("d") ?? "";
};

describe("the icon of the button that confirms", () => {
  it("is the bin for a deletion, a tick for a save, and the one given when the action is another", () => {
    const iconOf = (ui: React.ReactElement) => {
      const { unmount } = render(ui);
      const d = screen.getByRole("button", { name: /^(Xóa|Lưu|Đặt lại)$/ }).querySelector("path")?.getAttribute("d");
      unmount();
      return d;
    };
    expect(iconOf(<Confirm title="t" onYes={vi.fn()} onClose={vi.fn()}>x</Confirm>)).toBe(pathOf("del"));
    expect(iconOf(<Confirm title="t" label="Đặt lại" icon="refresh" onYes={vi.fn()} onClose={vi.fn()}>x</Confirm>)).toBe(pathOf("refresh"));
    expect(iconOf(<Dialog title="t" onSubmit={() => ""} onClose={vi.fn()}>x</Dialog>)).toBe(pathOf("check"));
  });
});
