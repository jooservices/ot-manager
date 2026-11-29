import { type ReactNode, useEffect, useRef, useState } from "react";
import { AppBar, Box, Button, Container, IconButton, ListItemText, Menu, MenuItem, Select, Tab, Tabs, Toolbar, Typography } from "@mui/material";
import MoreVertIcon from "@mui/icons-material/MoreVert";
import { api } from "../lib/api";
import { monthLabel } from "../lib/format";
import { MONTH_VIEWS, type ViewId, hashOf } from "../lib/route";
import { useApp } from "../state/AppState";
import { Confirm, Notice, Toast, Waiting } from "./Dialogs";

export const NAV: { id: ViewId; label: string }[] = [
  { id: "duyet-ot", label: "Duyệt OT" },
  { id: "cham-cong", label: "Chấm công" },
  { id: "tinh-ot", label: "Tính OT" },
  { id: "nhan-su", label: "Nhân sự" },
  { id: "phong-ban", label: "Phòng ban" },
  { id: "ngay-le", label: "Ngày lễ" },
  { id: "quy-tac-ot", label: "Quy tắc OT" },
];

/** The nav tab a view belongs to: both calculation views live under "Tính OT". */
export const navOf = (view: ViewId): ViewId => (view === "tinh-ot-chi-tiet" ? "tinh-ot" : view);

export interface ShellProps {
  view: ViewId;
  /** True while there are edits that leaving the screen would lose. */
  dirty: boolean;
  discard: () => void;
  children: ReactNode;
}

/** The frame of every screen: app bar, navigation, month selector, the menu and the footer. */
export function Shell({ view, dirty, discard, children }: ShellProps) {
  const app = useApp();
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [leaving, setLeaving] = useState<ViewId | null>(null);
  const [quit, setQuit] = useState<"ask" | "done" | null>(null);
  const [sampleAsk, setSampleAsk] = useState(false);
  const restore = useRef<HTMLInputElement>(null);
  const months = app.boot?.months ?? [];

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const navigate = (target: ViewId) => (dirty && target !== view ? setLeaving(target) : (window.location.hash = hashOf(target)));
  const loadSample = async () => {
    setSampleAsk(false);
    const error = await app.run("Đang nạp dữ liệu mẫu…", async () => { await api.loadSample(); await app.reload(); });
    app.say(error || "Đã nạp dữ liệu mẫu.");
  };
  const onRestore = async (file: File | undefined) => {
    if (!file) return;
    const error = await app.run("Đang khôi phục dữ liệu…", async () => { await api.restore(await file.arrayBuffer()); await app.reload(); });
    app.say(error || "Đã khôi phục dữ liệu từ file sao lưu.");
  };
  const stop = async () => {
    await api.shutdown().catch(() => undefined);
    setQuit("done");
  };

  return (
    <Box sx={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <AppBar position="sticky" color="default" enableColorOnDark elevation={0} sx={{ borderBottom: 1, borderColor: "divider", bgcolor: "background.paper" }}>
        <Toolbar sx={{ gap: 4 }}>
          <Typography variant="h3" component="div" sx={{ fontWeight: 600 }}>OT Manager</Typography>
          <Tabs value={navOf(view)} onChange={(_e, v: ViewId) => navigate(v)} variant="scrollable" sx={{ flex: 1 }} aria-label="Các màn hình">
            {NAV.map((n) => (<Tab key={n.id} value={n.id} label={n.label} id={`nav-${n.id}`} />))}
          </Tabs>
          {MONTH_VIEWS.includes(view) && months.length > 0 && (
            <Select value={app.month} onChange={(e) => app.setMonth(Number(e.target.value))} inputProps={{ "aria-label": "Tháng đang xem" }} sx={{ minWidth: 150, height: 36 }}>
              {months.map((m) => (<MenuItem key={m} value={m}>{monthLabel(m)}</MenuItem>))}
            </Select>
          )}
          <IconButton aria-label="Menu ứng dụng" onClick={(e) => setMenu(e.currentTarget)}><MoreVertIcon /></IconButton>
          <Menu anchorEl={menu} open={menu !== null} onClose={() => setMenu(null)}>
            <MenuItem onClick={() => { setMenu(null); setSampleAsk(true); }}><ListItemText primary="Nạp dữ liệu mẫu" /></MenuItem>
            <MenuItem component="a" href={api.backupUrl} download onClick={() => setMenu(null)}><ListItemText primary="Sao lưu dữ liệu" /></MenuItem>
            <MenuItem onClick={() => { setMenu(null); restore.current?.click(); }}><ListItemText primary="Khôi phục từ file sao lưu" /></MenuItem>
            <MenuItem onClick={() => { setMenu(null); setQuit("ask"); }}><ListItemText primary="Thoát ứng dụng" /></MenuItem>
          </Menu>
          <input ref={restore} type="file" accept=".db" hidden aria-label="Chọn file sao lưu" onChange={(e) => { void onRestore(e.target.files?.[0]); e.target.value = ""; }} />
        </Toolbar>
      </AppBar>
      <Container maxWidth={false} sx={{ flex: 1, py: 6 }}>{children}</Container>
      <Box component="footer" sx={{ py: 4, textAlign: "center", color: "text.secondary", fontSize: 12 }}>© 2026 · Made by ciu bự for Zú lép</Box>

      <Waiting text={app.busy} />
      <Toast message={app.toast} onClose={app.clearToast} />
      {leaving && (
        <Confirm title="Có thay đổi chưa lưu" confirm="Rời trang" danger onClose={() => setLeaving(null)} onConfirm={() => { const target = leaving; setLeaving(null); discard(); window.location.hash = hashOf(target); }}>
          Bạn đã sửa Quy tắc OT nhưng chưa lưu. Rời trang sẽ bỏ các thay đổi này.
        </Confirm>
      )}
      {sampleAsk && (
        <Confirm title="Nạp dữ liệu mẫu" confirm="Nạp dữ liệu mẫu" danger onClose={() => setSampleAsk(false)} onConfirm={() => void loadSample()}>
          Dữ liệu hiện có (nhân sự, phòng ban, ngày lễ, quy tắc và hai file đã nhập) sẽ bị thay bằng dữ liệu mẫu. Thao tác này không hoàn tác.
        </Confirm>
      )}
      {quit === "ask" && (
        <Confirm title="Thoát ứng dụng" confirm="Thoát" onClose={() => setQuit(null)} onConfirm={() => void stop()}>
          Ứng dụng sẽ dừng. Dữ liệu đã lưu được giữ nguyên; chạy lại file OT Manager để dùng tiếp.
        </Confirm>
      )}
      {quit === "done" && (
        <Notice title="Đã thoát" onClose={() => setQuit(null)}>
          <Typography>OT Manager đã dừng. Có thể đóng tab này.</Typography>
        </Notice>
      )}
    </Box>
  );
}

/** A button that links to another screen. */
export function GoButton({ view, params, children }: { view: ViewId; params?: Record<string, string>; children: ReactNode }) {
  return <Button component="a" href={hashOf(view, params)}>{children}</Button>;
}
