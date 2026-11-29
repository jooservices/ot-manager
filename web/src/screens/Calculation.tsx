import { useMemo, useState } from "react";
import { Alert, Box, Button, IconButton, Paper, Stack, Tab, Tabs, Tooltip, Typography } from "@mui/material";
import DownloadIcon from "@mui/icons-material/Download";
import VisibilityIcon from "@mui/icons-material/Visibility";
import { DataTable } from "../components/DataTable";
import { Notice } from "../components/Dialogs";
import { Page } from "../components/Page";
import { api } from "../lib/api";
import { hoursText, isoToVn, moneyText, monthLabel, weekdayNames } from "../lib/format";
import { go } from "../lib/route";
import type { Column, Filter, FilterValues } from "../lib/tableLogic";
import { distinct } from "../lib/tableLogic";
import { useApp } from "../state/AppState";
import type { DetailRow, SummaryRow, UnregisteredRow } from "../types";

const TYPE_NAME: Record<string, string> = { ordinary: "Thường", rest: "Nghỉ", holiday: "Lễ" };
const BAND_NAME = ["0h–6h", "6h–22h", "22h–24h"];
const muted = (text: string, zero: boolean) => (zero ? <Typography component="span" color="text.secondary">{text}</Typography> : text);
const hoursCell = (m: number) => muted(hoursText(m), m === 0);
const moneyCell = (n: number) => muted(moneyText(n), n === 0);
const sum = <R,>(rows: R[], f: (r: R) => number) => rows.reduce((a, r) => a + f(r), 0);

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Paper variant="outlined" sx={{ p: 4, flex: 1, minWidth: 200 }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="h2" component="div" sx={{ my: 1 }}>{value}</Typography>
      <Typography variant="caption" color="text.secondary">{sub}</Typography>
    </Paper>
  );
}

function summaryColumns(): Column<SummaryRow>[] {
  const hours = (id: string, label: string, f: (r: SummaryRow) => number, tip?: string): Column<SummaryRow> => ({
    id, label, tip, align: "right", value: f, render: (r) => hoursCell(f(r)), total: (rows) => hoursText(sum(rows, f)),
  });
  const money = (id: string, label: string, f: (r: SummaryRow) => number): Column<SummaryRow> => ({
    id, label, align: "right", value: f, render: (r) => moneyCell(f(r)), total: (rows) => moneyText(sum(rows, f)),
  });
  return [
    { id: "#", label: "#", value: (r) => r.employeeId },
    { id: "code", label: "Mã NV", value: (r) => r.code || "~", render: (r) => r.code || "—" },
    { id: "name", label: "Họ và Tên", value: (r) => r.name, render: (r) => <a href={`#tinh-ot-chi-tiet?emp=${r.employeeId}`} style={{ color: "inherit" }}>{r.name}</a> },
    { id: "dept", label: "Phòng", value: (r) => r.deptName },
    { id: "hourly", label: "Lương giờ (đ)", align: "right", value: (r) => r.hourly, render: (r) => moneyText(r.hourly) },
    { id: "count", label: "Số lần OT", align: "right", value: (r) => r.count, render: (r) => muted(String(r.count), r.count === 0), total: (rows) => sum(rows, (r) => r.count) },
    hours("minutes", "Giờ OT được tính", (r) => r.minutes),
    hours("dx", "Vượt ngày (giờ)", (r) => r.dayExcess, "Giờ vượt mốc OT trong ngày (4 giờ ngày thường, 12 giờ ngày nghỉ và lễ)"),
    hours("mx", "Vượt tháng (giờ)", (r) => r.monthExcess, "Giờ vượt mốc OT trong tháng"),
    hours("yx", "Vượt năm (giờ)", (r) => r.yearExcess, "Giờ vượt mốc OT trong năm"),
    hours("tax", "Giờ chịu thuế", (r) => r.taxable, "Giờ vượt ít nhất một mốc; một giờ vượt nhiều mốc chỉ tính một lần"),
    money("money", "Tiền OT (đ)", (r) => r.money),
    money("taxMoney", "Tiền OT chịu thuế (đ)", (r) => r.taxMoney),
    { id: "ytd", label: "OT lũy kế năm (giờ)", tip: "Cộng dồn từ dữ liệu đã nạp đến hết tháng đang xem", align: "right", value: (r) => r.yearToDate, render: (r) => hoursCell(r.yearToDate) },
  ];
}

function detailColumns(open: (row: DetailRow) => void): Column<DetailRow>[] {
  const hours = (id: string, label: string, f: (r: DetailRow) => number, tip?: string): Column<DetailRow> => ({
    id, label, tip, align: "right", value: f, render: (r) => hoursCell(f(r)), total: (rows) => hoursText(sum(rows, f)),
  });
  return [
    { id: "#", label: "#", value: (r) => r.index + 1 },
    { id: "code", label: "Mã NV", value: (r) => r.code || "~", render: (r) => r.code || "—" },
    { id: "name", label: "Họ và Tên", value: (r) => r.name },
    { id: "dept", label: "Phòng", value: (r) => r.deptName, render: (r) => r.deptName || "—", hidden: true },
    { id: "day", label: "Ngày", value: (r) => r.day, render: (r) => `${isoToVn(r.day)} · ${weekdayNames[r.weekday]}` },
    { id: "window", label: "Giờ duyệt", value: (r) => r.start, render: (r) => `${r.start}–${r.end}` },
    { id: "present", label: "Có mặt", value: (r) => r.presentFrom, render: (r) => (r.presentFrom ? `${r.presentFrom}–${r.presentTo}` : "—") },
    hours("minutes", "Giờ được tính", (r) => r.minutes),
    { id: "types", label: "Loại ngày", value: (r) => r.types.join(","), render: (r) => (r.types.length ? r.types.map((t) => TYPE_NAME[t]).join(", ") : "—") },
    hours("dx", "Vượt ngày", (r) => r.dayExcess, "Giờ vượt mốc OT trong ngày"),
    hours("mx", "Vượt tháng", (r) => r.monthExcess, "Giờ vượt mốc OT trong tháng"),
    hours("yx", "Vượt năm", (r) => r.yearExcess, "Giờ vượt mốc OT trong năm"),
    hours("tax", "Giờ chịu thuế", (r) => r.taxable, "Giờ vượt ít nhất một mốc; một giờ vượt nhiều mốc chỉ tính một lần"),
    { id: "money", label: "Tiền OT (đ)", align: "right", value: (r) => r.money, render: (r) => moneyCell(r.money), total: (rows) => moneyText(sum(rows, (r) => r.money)) },
    { id: "taxMoney", label: "Tiền OT chịu thuế (đ)", align: "right", value: (r) => r.taxMoney, render: (r) => moneyCell(r.taxMoney), total: (rows) => moneyText(sum(rows, (r) => r.taxMoney)) },
    { id: "note", label: "Ghi chú", value: (r) => r.note, render: (r) => (<>{r.note}{r.late && " · Đăng ký nộp sau"}</>) },
    { id: "view", label: "Chi tiết", value: () => "", render: (r) => (<Tooltip title="Xem cách tính"><IconButton size="small" aria-label="Xem cách tính" onClick={() => open(r)}><VisibilityIcon fontSize="small" /></IconButton></Tooltip>) },
  ];
}

const RESULT_OPTIONS: [string, string][] = [["paid", "Được tính tiền"], ["none", "Không được tính"], ["less", "Thực tế ít hơn giờ duyệt"], ["nomatch", "Không tìm thấy nhân sự"]];
const YES_NO: [string, string][] = [["yes", "Có"], ["no", "Không"]];

function detailFilters(): Filter<DetailRow>[] {
  return [
    { id: "dept", label: "Phòng", kind: "select", options: (r) => distinct(r, (x) => x.deptName), test: (r, v) => r.deptName === v },
    { id: "emp", label: "Nhân sự", kind: "select", options: (rows) => [...new Map(rows.filter((r) => r.employeeId).map((r) => [String(r.employeeId), `${r.code} · ${r.name}`])).entries()], test: (r, v) => String(r.employeeId) === v },
    { id: "type", label: "Loại ngày", kind: "select", options: () => Object.entries(TYPE_NAME), test: (r, v) => r.types.includes(v) },
    { id: "tax", label: "Có giờ chịu thuế", kind: "select", options: () => YES_NO, test: (r, v) => (v === "yes") === r.taxable > 0 },
    {
      id: "kq", label: "Kết quả", kind: "select", options: () => RESULT_OPTIONS,
      test: (r, v) => (v === "paid" ? r.minutes > 0 : v === "none" ? r.minutes === 0 : v === "less" ? r.note === "Thực tế ít hơn giờ duyệt" : r.employeeId === 0),
    },
    { id: "late", label: "Nộp đăng ký", kind: "select", options: () => [["late", "Nộp sau ngày OT"]], test: (r) => r.late },
  ];
}

function summaryFilters(): Filter<SummaryRow>[] {
  return [
    { id: "dept", label: "Phòng", kind: "select", options: (r) => distinct(r, (x) => x.deptName), test: (r, v) => r.deptName === v },
    { id: "ot", label: "Có OT", kind: "select", options: () => YES_NO, test: (r, v) => (v === "yes") === r.minutes > 0 },
    { id: "tax", label: "Có giờ chịu thuế", kind: "select", options: () => YES_NO, test: (r, v) => (v === "yes") === r.taxable > 0 },
  ];
}

function RegistrationDialog({ row, onClose }: { row: DetailRow; onClose: () => void }) {
  return (
    <Notice title="Chi tiết tính OT" wide onClose={onClose}>
      <Typography>
        {row.name}{row.code && ` (${row.code}, ${row.deptName})`} · {isoToVn(row.day)}<br />
        Giờ duyệt {row.start}–{row.end} · Có mặt {row.presentFrom ? `${row.presentFrom}–${row.presentTo}` : "—"} · Giờ được tính <b>{hoursText(row.minutes)}</b> · {row.note}
      </Typography>
      {row.segments.length > 0 ? (
        <DataTable label="Chi tiết theo khung giờ" rows={row.segments} rowKey={(s) => `${s.day}${s.band}`} searchText={(s) => s.day} columns={[
          { id: "day", label: "Ngày", value: (s) => s.day, render: (s) => isoToVn(s.day) },
          { id: "band", label: "Khung giờ", value: (s) => s.band, render: (s) => BAND_NAME[s.band] ?? "" },
          { id: "type", label: "Loại ngày", value: (s) => s.type, render: (s) => TYPE_NAME[s.type] ?? s.type },
          { id: "min", label: "Giờ", align: "right", value: (s) => s.minutes, render: (s) => hoursText(s.minutes) },
          { id: "coef", label: "Hệ số", align: "right", value: (s) => s.coef, render: (s) => s.coef.toLocaleString("vi-VN") },
          { id: "dx", label: "Vượt ngày", align: "right", value: (s) => s.dayExcess, render: (s) => hoursText(s.dayExcess) },
          { id: "mx", label: "Vượt tháng", align: "right", value: (s) => s.monthExcess, render: (s) => hoursText(s.monthExcess) },
          { id: "yx", label: "Vượt năm", align: "right", value: (s) => s.yearExcess, render: (s) => hoursText(s.yearExcess) },
          { id: "tax", label: "Giờ chịu thuế", align: "right", value: (s) => s.taxable, render: (s) => hoursText(s.taxable) },
          { id: "money", label: "Tiền OT (đ)", align: "right", value: (s) => s.money, render: (s) => moneyText(s.money) },
          { id: "taxMoney", label: "Tiền OT chịu thuế (đ)", align: "right", value: (s) => s.taxMoney, render: (s) => moneyText(s.taxMoney) },
        ]} />
      ) : (
        <Typography color="text.secondary" sx={{ mt: 3 }}>Đăng ký này không có giờ được tính.</Typography>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 3 }}>
        Tiền OT = giờ × hệ số × lương giờ, làm tròn đến đồng theo từng khung giờ. Giờ chịu thuế là giờ vượt mốc ngày, tháng hoặc năm.
      </Typography>
    </Notice>
  );
}

function UnregisteredDialog({ rows, onClose }: { rows: UnregisteredRow[]; onClose: () => void }) {
  return (
    <Notice title="Có mặt ngoài giờ, không đăng ký OT" wide onClose={onClose}>
      <Typography sx={{ mb: 3 }}>Các lượt này không được tính tiền vì không có đăng ký OT được duyệt.</Typography>
      <DataTable label="Có mặt ngoài giờ" rows={rows} rowKey={(r) => `${r.code}${r.day}`} searchText={(r) => `${r.code} ${r.name}`} columns={[
        { id: "code", label: "Mã NV", value: (r) => r.code },
        { id: "name", label: "Họ và Tên", value: (r) => r.name },
        { id: "day", label: "Ngày", value: (r) => r.day, render: (r) => isoToVn(r.day) },
        { id: "present", label: "Có mặt", value: (r) => r.from, render: (r) => `${r.from}–${r.to}` },
        { id: "min", label: "Giờ ngoài giờ", align: "right", value: (r) => r.minutes, render: (r) => hoursText(r.minutes) },
      ]} />
    </Notice>
  );
}

/** "Tính OT": the totals, the data-quality findings and the two tables (per person, per registration). */
export function Calculation({ tab, initial }: { tab: "tinh-ot" | "tinh-ot-chi-tiet"; initial: Record<string, string> }) {
  const { report, month } = useApp();
  const [viewing, setViewing] = useState<DetailRow | null>(null);
  const [unregistered, setUnregistered] = useState(false);
  const columns = useMemo(() => summaryColumns(), []);
  const detail = useMemo(() => detailColumns(setViewing), []);
  const summary = useMemo(() => summaryFilters(), []);
  const filters = useMemo(() => detailFilters(), []);
  const start: FilterValues = { emp: initial.emp, kq: initial.kq, late: initial.late === "1" ? "late" : undefined };
  const q = report?.quality;
  const items: [number, string, () => void, string][] = q
    ? [
        [q.noSalary, "nhân sự chưa có lương", () => go("nhan-su", { salary: "none" }), "Xem"],
        [q.unmatched, "đăng ký OT không khớp nhân sự", () => go("tinh-ot-chi-tiet", { kq: "nomatch" }), "Xem"],
        [q.unregistered, "lượt có mặt ngoài giờ mà không đăng ký OT (không tính tiền)", () => setUnregistered(true), "Xem danh sách"],
        [q.late, "đăng ký nộp sau ngày OT", () => go("tinh-ot-chi-tiet", { late: "1" }), "Xem"],
      ].filter((i) => (i[0] as number) > 0) as [number, string, () => void, string][]
    : [];

  return (
    <Page
      title="Tính OT"
      sub="Tiền OT và tiền OT chịu thuế của từng nhân sự, tính từ file đăng ký OT, file chấm công và các thiết lập."
      actions={report && report.month !== 0 ? <Button variant="outlined" startIcon={<DownloadIcon />} component="a" href={api.exportUrl(report.month)}>Xuất Excel</Button> : undefined}
    >
      {report && report.month !== 0 && (
        <>
          <Stack direction="row" sx={{ gap: 4, flexWrap: "wrap" }}>
            <Kpi label="Giờ OT được tính" value={hoursText(report.kpi.minutes)} sub={`giờ trong ${monthLabel(report.month).toLowerCase()}`} />
            <Kpi label="Tiền OT" value={`${moneyText(report.kpi.money)} đ`} sub="tổng của mọi nhân sự" />
            <Kpi label="Giờ OT chịu thuế" value={hoursText(report.kpi.taxable)} sub="giờ vượt mốc ngày, tháng hoặc năm" />
            <Kpi label="Tiền OT chịu thuế" value={`${moneyText(report.kpi.taxMoney)} đ`} sub="phần tiền của các giờ chịu thuế" />
          </Stack>
          {report.firstDay && <Alert severity="info">Lũy kế năm chỉ tính từ dữ liệu đã nạp (từ {isoToVn(report.firstDay)}), nên mốc năm có thể chạm muộn hơn thực tế.</Alert>}
          <Alert severity={items.length ? "warning" : "success"} role="status">
            <Typography sx={{ fontWeight: 500 }}>{items.length ? "Cần kiểm tra" : "Không có vấn đề cần kiểm tra"}</Typography>
            {items.map(([n, text, action, label]) => (
              <Box key={text} sx={{ display: "inline-flex", alignItems: "center", gap: 2, mr: 4 }}>
                {n} {text} <Button size="small" onClick={action}>{label}</Button>
              </Box>
            ))}
          </Alert>
        </>
      )}
      <Tabs value={tab} aria-label="Cách xem" sx={{ borderBottom: 1, borderColor: "divider" }}>
        <Tab component="a" href="#tinh-ot" value="tinh-ot" label="Tổng hợp theo người" />
        <Tab component="a" href="#tinh-ot-chi-tiet" value="tinh-ot-chi-tiet" label="Chi tiết từng lần OT" />
      </Tabs>
      {!report || report.month === 0 ? (
        <Alert severity="info">Chưa có dữ liệu. Vào Duyệt OT và Chấm công để chọn file Excel, hoặc nạp dữ liệu mẫu ở menu góc phải.</Alert>
      ) : tab === "tinh-ot" ? (
        <DataTable key={`s${month}`} label="Tổng hợp theo người" rows={report.summary} columns={columns} filters={summary} rowKey={(r) => String(r.employeeId)} pin={3} pinWidths={[56, 96]} searchText={(r) => `${r.code} ${r.name} ${r.deptName}`} />
      ) : (
        <DataTable key={`d${month}${JSON.stringify(start)}`} label="Chi tiết từng lần OT" rows={report.details} columns={detail} filters={filters} initialFilters={start} rowKey={(r) => String(r.index)} pin={3} pinWidths={[56, 96]} searchText={(r) => `${r.code} ${r.name} ${r.deptName}`} />
      )}
      {viewing && <RegistrationDialog row={viewing} onClose={() => setViewing(null)} />}
      {unregistered && report && <UnregisteredDialog rows={report.unregistered} onClose={() => setUnregistered(false)} />}
    </Page>
  );
}
