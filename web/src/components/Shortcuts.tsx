import { useEffect } from "react";
import { Notice } from "./Dialog";

/** What the keys do, shown by "?" and listed once so that the help and the handler cannot drift apart. */
export const SHORTCUTS: { keys: string; does: string }[] = [
  { keys: "Alt + 1 … 9", does: "Mở màn hình thứ 1 … 9 ở thanh bên" },
  { keys: "/", does: "Đến ô tìm kiếm của bảng" },
  { keys: "Alt + T", does: "Đổi giao diện sáng / tối" },
  { keys: "?", does: "Mở bảng phím tắt này" },
  { keys: "Esc", does: "Đóng hộp thoại" },
  { keys: "Ctrl + Enter (⌘ + Enter trên Mac)", does: "Lưu hộp thoại đang mở" },
];

/** The list of shortcuts. */
export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <Notice title="Phím tắt" onClose={onClose}>
      <dl className="keys">
        {SHORTCUTS.map((s) => (<div key={s.keys} style={{ display: "contents" }}><dt><kbd>{s.keys}</kbd></dt><dd>{s.does}</dd></div>))}
      </dl>
    </Notice>
  );
}

/** Whether a key press happens inside a box where the person is typing. */
export const isTyping = (target: EventTarget | null): boolean => target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));

export interface Keys {
  /** Opens the nth screen (0-based) of the sidebar. */
  screen: (n: number) => void;
  theme: () => void;
  help: () => void;
}

/** Listens for the shortcuts while no dialog is open; a dialog has keys of its own. */
export function useShortcuts({ screen, theme, help }: Keys): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="dialog"]')) return;
      const digit = /^Digit([1-9])$/.exec(e.code);
      if (e.altKey && !e.ctrlKey && !e.metaKey && digit) {
        e.preventDefault();
        screen(Number(digit[1]) - 1);
      } else if (e.altKey && e.code === "KeyT") {
        e.preventDefault();
        theme();
      } else if (!e.altKey && !e.ctrlKey && !e.metaKey && !isTyping(e.target)) {
        if (e.key === "?") help();
        else if (e.key === "/") {
          e.preventDefault();
          document.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [screen, theme, help]);
}
