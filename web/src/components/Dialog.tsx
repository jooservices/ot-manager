import { Icon, type IconName } from "../icons";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";

export interface DialogProps {
  title: string;
  children?: ReactNode;
  /** Runs when the form is submitted; returns an error message, or "" when it worked (the dialog then closes). */
  onSubmit: () => Promise<string> | string;
  onClose: () => void;
  submit?: string;
  cancel?: string;
  danger?: boolean;
  /** The icon of the submit button; the bin for a dangerous action and a tick otherwise, unless given. */
  icon?: IconName;
  wide?: boolean;
  hideCancel?: boolean;
  /** A second action on the left, usually "Xóa". */
  extra?: { label: string; onClick: () => void };
}

/** The one dialog of the application: title, fields, an error line and the actions. */
export function Dialog({ title, children, onSubmit, onClose, submit = "Lưu", cancel = "Hủy", danger, icon, wide, hideCancel, extra }: DialogProps) {
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    // Esc closes; Ctrl+Enter (⌘+Enter on a Mac) saves from any box, even a multi-line one.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) form.current?.requestSubmit();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    const message = await onSubmit();
    if (message) setError(message);
    else onClose();
  };
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form ref={form} className={`dialog${wide ? " dlgwide" : ""}`} noValidate role="dialog" aria-modal="true" aria-labelledby="dlgT" onSubmit={(e) => void send(e)}>
        <h3 id="dlgT">{title}</h3>
        {children}
        {error && <p className="err">{error}</p>}
        <div className="dlgact">
          {extra && (
            <>
              <button type="button" className="btn danger" onClick={() => { onClose(); extra.onClick(); }}><Icon name="del" />{extra.label}</button>
              <span className="grow" />
            </>
          )}
          {!hideCancel && <button type="button" className="btn" onClick={onClose}><Icon name="close" />{cancel}</button>}
          <button type="submit" className={`btn ${danger ? "danger" : "primary"}`}><Icon name={icon ?? (danger ? "del" : "check")} />{submit}</button>
        </div>
      </form>
    </div>
  );
}

/** Asks before something that cannot be undone. */
export function Confirm({ title, children, onYes, onClose, label = "Xóa", icon }: { title: string; children: ReactNode; onYes: () => void; onClose: () => void; label?: string; icon?: IconName }) {
  return (
    <Dialog title={title} submit={label} danger icon={icon} onClose={onClose} onSubmit={() => { onYes(); return ""; }}>
      <p>{children}</p>
    </Dialog>
  );
}

/** Tells something and has only a close button. */
export function Notice({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return <Dialog title={title} submit="Đóng" hideCancel wide={wide} onClose={onClose} onSubmit={() => ""}>{children}</Dialog>;
}

/** The waiting layer. */
export function Busy({ text }: { text: string }) {
  if (!text) return null;
  return (
    <div className="busy" role="status" aria-live="polite">
      <div className="spin" />
      <p>{text}</p>
    </div>
  );
}

/** The toast: a short message at the bottom that goes away by itself. */
export function Toast({ message, undo, onClose }: { message: string; undo?: (() => void) | null; onClose: () => void }) {
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(onClose, undo ? 9000 : 3600);
    return () => clearTimeout(timer);
  }, [message, undo, onClose]);
  if (!message) return null;
  return (
    <div className="toast" role="status">
      {message}
      {undo && <button className="link" type="button" onClick={() => { onClose(); undo(); }}><Icon name="undo" />Hoàn tác</button>}
    </div>
  );
}

/** The list of messages in a dialog: a bold heading with the count, at most `max` items. */
export function Findings({ items, kind, title, max = 8 }: { items: string[]; kind: "bad" | "warn"; title: string; max?: number }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  return (
    <>
      <p className={`sec ${kind}`}>{title} ({items.length})</p>
      <ul className={all ? "scroll" : undefined}>
        {(all ? items : items.slice(0, max)).map((m) => <li key={m}>{m}</li>)}
      </ul>
      {items.length > max && <p><button className="link" type="button" onClick={() => setAll(!all)}>{all ? "Thu gọn" : `Xem tất cả ${items.length} mục`}</button></p>}
    </>
  );
}
