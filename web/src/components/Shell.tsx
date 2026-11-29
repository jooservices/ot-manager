import { type ReactNode, useEffect, useState } from "react";
import { Icon, type IconName } from "../icons";
import { monthLabel } from "../lib/format";
import { useTheme } from "../lib/theme";
import { MONTH_VIEWS, type ViewId, hashOf } from "../lib/route";
import { useApp } from "../state/AppState";
import { Busy, Confirm, Toast } from "./Dialog";

interface NavItem {
  id: ViewId;
  label: string;
  sub: string;
  icon: IconName;
}

export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Quản lý",
    items: [
      { id: "duyet-ot", label: "Duyệt OT", sub: "Danh sách đăng ký", icon: "duyet" },
      { id: "cham-cong", label: "Chấm công", sub: "Giờ vào, giờ ra", icon: "chamcong" },
      { id: "tinh-ot", label: "Tính OT", sub: "Tiền OT, chịu thuế", icon: "tinh" },
    ],
  },
  {
    title: "Thiết lập",
    items: [
      { id: "nhan-su", label: "Nhân sự", sub: "Phòng, lương", icon: "nhansu" },
      { id: "phong-ban", label: "Phòng ban", sub: "Key, ngày nghỉ", icon: "phongban" },
      { id: "quy-tac-ot", label: "Quy tắc OT", sub: "Mốc giờ, hệ số", icon: "quytac" },
      { id: "ngay-le", label: "Ngày lễ", sub: "Lịch cả năm", icon: "ngayle" },
      { id: "du-lieu", label: "Dữ liệu", sub: "Mẫu, sao lưu", icon: "data" },
      { id: "nhat-ky", label: "Nhật ký", sub: "Đã làm gì", icon: "file" },
    ],
  },
];

const NEEDS_FILES = "Cần có file Duyệt OT hoặc file Chấm công trước khi tính OT.";

/** The nav entry a view belongs to: both calculation views live under "Tính OT". */
export const navOf = (view: ViewId): ViewId => (view.startsWith("tinh-ot") ? "tinh-ot" : view);

export interface ShellProps {
  view: ViewId;
  /** True while there are edits that leaving the screen would lose. */
  dirty: boolean;
  discard: () => void;
  children: ReactNode;
}

/** The frame of every screen: app bar with the month, the sidebar, the content and the footer. */
export function Shell({ view, dirty, discard, children }: ShellProps) {
  const app = useApp();
  const [leaving, setLeaving] = useState<ViewId | null>(null);
  const boot = app.boot;
  const months = boot?.months ?? [];

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // The calculation has nothing to work on until a file is loaded: until then its entry cannot be used.
  const ready = boot !== null && (boot.files.ot.loaded || boot.files.bcc.loaded);
  const blocked = (id: ViewId) => id === "tinh-ot" && !ready;
  const [theme, toggleTheme] = useTheme();
  const go = (target: ViewId) => {
    window.location.hash = hashOf(target);
  };
  return (
    <>
      <header className="appbar">
        <h1>Quản lý OT</h1>
        <span className="grow" />
        <button className="ibtn theme" type="button" title={theme === "dark" ? "Giao diện sáng" : "Giao diện tối"} aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"} onClick={toggleTheme}><Icon name={theme === "dark" ? "sun" : "moon"} /></button>
        {MONTH_VIEWS.includes(view) && months.length > 0 && (
          <label className="mselect">
            Tháng
            <select aria-label="Tháng đang xem" value={app.month} onChange={(e) => app.setMonth(Number(e.target.value))}>
              {months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
            </select>
          </label>
        )}
      </header>
      <div className="shell">
        <nav aria-label="Màn hình">
          {NAV_GROUPS.map((g) => (
            <div key={g.title} style={{ display: "contents" }}>
              <div className="grp">{g.title}</div>
              {g.items.map((n) => (
                <a
                  key={n.id}
                  href={hashOf(n.id)}
                  aria-current={navOf(view) === n.id ? "page" : undefined}
                  aria-disabled={blocked(n.id) || undefined}
                  title={blocked(n.id) ? NEEDS_FILES : undefined}
                  tabIndex={blocked(n.id) ? -1 : undefined}
                  onClick={(e) => {
                    if (blocked(n.id)) {
                      e.preventDefault();
                    } else if (dirty && n.id !== view) {
                      e.preventDefault();
                      setLeaving(n.id);
                    }
                  }}
                >
                  <Icon name={n.icon} />
                  <span>{n.label}<small>{n.sub}</small></span>
                </a>
              ))}
            </div>
          ))}
        </nav>
        <main>{children}</main>
      </div>
      <footer className="foot">© 2026 · Made by ciu bự for Zú lép</footer>
      <Busy text={app.busy} />
      <Toast message={app.toast} undo={app.toastUndo} onClose={app.clearToast} />
      {leaving && (
        <Confirm title="Có thay đổi chưa lưu" label="Rời trang" onClose={() => setLeaving(null)} onYes={() => { const target = leaving; setLeaving(null); discard(); go(target); }}>
          Bạn đã sửa Quy tắc OT nhưng chưa lưu. Rời trang sẽ bỏ các thay đổi này.
        </Confirm>
      )}
    </>
  );
}
