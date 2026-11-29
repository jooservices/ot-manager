import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SHORTCUTS, ShortcutHelp, isTyping, useShortcuts } from "./Shortcuts";
import { render } from "@testing-library/react";

afterEach(() => { document.body.innerHTML = ""; });

function Probe({ keys }: { keys: Parameters<typeof useShortcuts>[0] }) {
  useShortcuts(keys);
  return <input type="search" aria-label="Tìm" />;
}

const keys = () => ({ screen: vi.fn(), theme: vi.fn(), help: vi.fn() });

describe("shortcuts", () => {
  it("opens the nth screen with Alt and a digit, and changes the theme with Alt+T", () => {
    const k = keys();
    render(<Probe keys={k} />);
    fireEvent.keyDown(window, { code: "Digit3", altKey: true });
    expect(k.screen).toHaveBeenCalledWith(2);
    fireEvent.keyDown(window, { code: "KeyT", altKey: true });
    expect(k.theme).toHaveBeenCalledOnce();
  });

  it("opens the help with ? and goes to the search box with /, but not while typing", async () => {
    const k = keys();
    render(<Probe keys={k} />);
    fireEvent.keyDown(window, { key: "?" });
    expect(k.help).toHaveBeenCalledOnce();
    fireEvent.keyDown(window, { key: "/" });
    expect(screen.getByLabelText("Tìm")).toHaveFocus();
    fireEvent.keyDown(screen.getByLabelText("Tìm"), { key: "?" });
    expect(k.help).toHaveBeenCalledOnce();
    fireEvent.keyDown(window, { key: "x" });
    fireEvent.keyDown(window, { key: "?", ctrlKey: true });
    expect(k.help).toHaveBeenCalledOnce();
  });

  it("stays quiet while a dialog is open", () => {
    const k = keys();
    render(<><div role="dialog" /><Probe keys={k} /></>);
    fireEvent.keyDown(window, { code: "Digit1", altKey: true });
    expect(k.screen).not.toHaveBeenCalled();
  });

  it("knows where the person is typing", () => {
    expect(isTyping(null)).toBe(false);
    expect(isTyping(document.createElement("input"))).toBe(true);
    expect(isTyping(document.createElement("div"))).toBe(false);
    const editable = document.createElement("div");
    Object.defineProperty(editable, "isContentEditable", { value: true });
    expect(isTyping(editable)).toBe(true);
  });

  it("lists every shortcut in the help", async () => {
    const onClose = vi.fn();
    render(<ShortcutHelp onClose={onClose} />);
    for (const s of SHORTCUTS) expect(screen.getByText(s.does)).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(onClose).toHaveBeenCalled();
  });
});
