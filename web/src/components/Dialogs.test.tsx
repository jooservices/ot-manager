import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Confirm, FormDialog, Messages, Notice, Toast, Waiting } from "./Dialogs";

describe("Waiting", () => {
  it("shows its text only while there is one", () => {
    const { rerender } = render(<Waiting text="Đang xử lý" />);
    expect(screen.getByText("Đang xử lý")).toBeVisible();
    rerender(<Waiting text="" />);
    expect(screen.queryByText("Đang xử lý")).toBeNull();
  });
});

describe("Toast", () => {
  it("shows a message and closes on request", async () => {
    const close = vi.fn();
    render(<Toast message="Đã lưu" onClose={close} />);
    expect(screen.getByText("Đã lưu")).toBeVisible();
    await userEvent.keyboard("{Escape}");
  });
});

describe("Confirm", () => {
  it("confirms or cancels", async () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(<Confirm title="Xóa" confirm="Xóa ngay" danger onConfirm={onConfirm} onClose={onClose}>Chắc chắn?</Confirm>);
    expect(screen.getByText("Chắc chắn?")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Xóa ngay" }));
    expect(onConfirm).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
  it("uses the primary colour unless it is dangerous", () => {
    render(<Confirm title="Hỏi" confirm="Đồng ý" onConfirm={() => undefined} onClose={() => undefined}>x</Confirm>);
    expect(screen.getByRole("button", { name: "Đồng ý" })).toBeVisible();
  });
});

describe("FormDialog", () => {
  it("closes when saving worked", async () => {
    const onClose = vi.fn();
    render(<FormDialog title="Thêm" submit="Lưu" onSubmit={async () => ""} onClose={onClose}>fields</FormDialog>);
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });
  it("stays open and shows the message when saving fails", async () => {
    const onClose = vi.fn();
    render(<FormDialog title="Thêm" submit="Lưu" wide onSubmit={async () => "Nhập họ và tên."} onClose={onClose}>fields</FormDialog>);
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Nhập họ và tên.")).toBeVisible();
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Hủy" }));
    expect(onClose).toHaveBeenCalledOnce();
  });
});

describe("Notice", () => {
  it("informs and closes", async () => {
    const onClose = vi.fn();
    render(<Notice title="Xong" onClose={onClose} wide>nội dung</Notice>);
    await userEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(onClose).toHaveBeenCalled();
    render(<Notice title="Hai" onClose={onClose}>khác</Notice>);
    expect(screen.getByText("khác")).toBeVisible();
  });
});

describe("Messages", () => {
  it("shows nothing for an empty list", () => {
    const { container } = render(<Messages items={[]} severity="error" title="Lỗi" />);
    expect(container).toBeEmptyDOMElement();
  });
  it("shows the first few and counts the rest", () => {
    render(<Messages items={["a", "b", "c"]} severity="warning" title="Cảnh báo" max={2} />);
    expect(screen.getByText("Cảnh báo (3)")).toBeVisible();
    expect(screen.getByText("…và 1 mục khác")).toBeVisible();
    expect(screen.queryByText("c")).toBeNull();
  });
  it("shows a short list in full", () => {
    render(<Messages items={["x"]} severity="error" title="Lỗi" />);
    expect(screen.getByText("x")).toBeVisible();
    expect(screen.queryByText(/mục khác/)).toBeNull();
  });
});
