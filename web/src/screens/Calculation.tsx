import { useMemo, useState } from "react";
import { Notice } from "../components/Dialog";
import { Plain } from "../components/Plain";
import { Head, IconButton, Table } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { hoursText, isoToVn, monthLabel, moneyText, weekdayNames } from "../lib/format";
import { BAND_NAME, NEAR_CAP, TYPE_NAME, capShare, coefText, detailFlag, summaryFlag, summaryNote } from "../lib/ot";
import { go } from "../lib/route";
import { type Col, type Filter, showFiltered, uniq } from "../lib/tableLogic";
import { useApp, useData } from "../state/AppState";
import type { DetailRow, SegmentRow, SummaryRow, UnregisteredRow } from "../types";
import { EmployeeDialog } from "./People";
import { CalcTabs } from "./CalcTabs";
import { DepartmentOt } from "./DepartmentOt";
import { Kpis } from "./Kpis";
import { PersonOt } from "./PersonOt";
import { ApproveBox, UnclockedRow } from "./Approval";

const muted = (text: string, zero: boolean) => (zero ? <span className="muted">{text}</span> : text);
const hoursCell = (m: number) => muted(hoursText(m), m === 0);
const moneyCell = (n: number) => muted(moneyText(n), n === 0);
const sum = <R,>(rows: R[], f: (r: R) => number) => rows.reduce((a, r) => a + f(r), 0);
const YES_NO: [string, string][] = [["yes", "Có"], ["no", "Không"]];

function hours<R>(label: string, f: (r: R) => number, tip?: string): Col<R> {
  return { label, tip, cls: "num", sort: f, cell: (r) => hoursCell(f(r)), total: (rows) => hoursText(sum(rows, f)) };
}
function money<R>(label: string, f: (r: R) => number): Col<R> {
  return { label, cls: "num", sort: f, cell: (r) => moneyCell(f(r)), total: (rows) => moneyText(sum(rows, f)) };
}

/** The note under the tables that says what the colours of the rows mean. */
const flagLegend = (
  <>
    <span><i className="bad" />Số liệu không hợp lệ</span>
    <span><i className="diff" />Cần xem lại</span>
  </>
);

const baseSummaryCols: Col<SummaryRow>[] = [
  { label: "#", cls: "num", cell: (_r, n) => String(n) },
  { label: "Mã NV", sort: (r) => r.code || "~", cell: (r) => r.code || "—" },
  { label: "Họ và Tên", sort: (r) => r.name, cell: (r) => r.name },
  { label: "Phòng", sort: (r) => r.deptName, cell: (r) => r.deptName },
  { label: "Lương giờ (đ)", cls: "num", sort: (r) => r.hourly, cell: (r) => moneyText(r.hourly) },
  { label: "Số lần OT", cls: "num", sort: (r) => r.count, cell: (r) => muted(String(r.count), r.count === 0), total: (rows) => sum(rows, (r) => r.count) },
  hours("Giờ OT được tính", (r: SummaryRow) => r.minutes),
  hours("Vượt ngày (giờ)", (r: SummaryRow) => r.dayExcess, "Giờ vượt mốc OT trong ngày (4 giờ ngày thường, 12 giờ ngày nghỉ và lễ)"),
  hours("Vượt tháng (giờ)", (r: SummaryRow) => r.monthExcess, "Giờ vượt mốc OT trong tháng"),
  hours("Vượt năm (giờ)", (r: SummaryRow) => r.yearExcess, "Giờ vượt mốc OT trong năm"),
  hours("Giờ chịu thuế", (r: SummaryRow) => r.taxable, "Giờ vượt ít nhất một mốc; một giờ vượt nhiều mốc chỉ tính một lần"),
  money("Tiền OT (đ)", (r: SummaryRow) => r.money),
  money("Tiền OT chịu thuế (đ)", (r: SummaryRow) => r.taxMoney),
  {
    label: "Chờ duyệt", tip: "OT không chấm công chưa được duyệt: chưa nằm trong các số trên, chỉ để xem", cls: "num", sort: (r) => r.pendingMinutes,
    cell: (r) => (r.pendingMinutes ? <span className="chip wait">{hoursText(r.pendingMinutes)} giờ · {moneyText(r.pendingMoney)} đ</span> : <span className="muted">—</span>),
  },
  { label: "OT lũy kế năm (giờ)", tip: "Cộng dồn từ dữ liệu đã nạp đến hết tháng đang xem", cls: "num", sort: (r) => r.yearToDate, cell: (r) => hoursCell(r.yearToDate) },
];

/** The column that shows how much of the monthly OT cap each person has used. */
const noteColumn = (capHours: number): Col<SummaryRow> => ({
  label: "Lưu ý", sort: (r) => summaryNote(r, capHours),
  cell: (r) => { const note = summaryNote(r, capHours); return note ? <span className={`chip ${summaryFlag(r, capHours) === "bad" ? "bad" : "wait"}`}>{note}</span> : null; },
});

const capColumn = (capHours: number): Col<SummaryRow> => ({
  label: "Mức dùng mốc tháng", tip: `Giờ OT được tính so với mốc ${capHours} giờ mỗi tháng; từ ${NEAR_CAP * 100}% là gần mốc`, cls: "num", sort: (r) => capShare(r.minutes, capHours),
  cell: (r) => {
    const share = capShare(r.minutes, capHours);
    if (r.minutes === 0) return <span className="muted">—</span>;
    return <span className={`chip ${share >= 1 ? "bad" : share >= NEAR_CAP ? "wait" : "neutral"}`}>{hoursText(r.minutes)} / {capHours} giờ ({Math.round(share * 100)}%)</span>;
  },
});

const FLAGS: [string, string][] = [["bad", "Số liệu không hợp lệ"], ["warn", "Cần xem lại"]];

const summaryFilters = (rows: SummaryRow[], capHours: number): Filter<SummaryRow>[] => [
  { label: "Lưu ý", options: () => FLAGS, test: (r, v) => summaryFlag(r, capHours) === v },
  { label: "Mốc tháng", options: () => [["near", `Từ ${NEAR_CAP * 100}% mốc trở lên`]], test: (r) => capShare(r.minutes, capHours) >= NEAR_CAP },
  { label: "Phòng", options: () => uniq(rows, (r) => r.deptName), test: (r, v) => r.deptName === v },
  { label: "Có OT", options: () => YES_NO, test: (r, v) => (v === "yes") === r.minutes > 0 },
  { label: "Có giờ chịu thuế", options: () => YES_NO, test: (r, v) => (v === "yes") === r.taxable > 0 },
];

function detailCols(addPerson: (name: string) => void): Col<DetailRow>[] {
  return [
    { label: "#", cls: "num", cell: (_r, n) => String(n) },
    { label: "Mã NV", sort: (r) => r.code || "~", cell: (r) => r.code || "—" },
    { label: "Họ và Tên", sort: (r) => r.name, cell: (r) => (r.employeeId ? r.name : <>{r.name} <IconButton label={`Thêm nhân sự ${r.name}`} icon="add" onClick={() => addPerson(r.name)} /></>) },
    { label: "Phòng", sort: (r) => r.deptName, cell: (r) => r.deptName || "—" },
    { label: "Ngày", sort: (r) => r.day, cell: (r) => `${isoToVn(r.day)} · ${weekdayNames[r.weekday]}` },
    { label: "Giờ duyệt", sort: (r) => r.start, cell: (r) => `${r.start}–${r.end}` },
    { label: "Có mặt", sort: (r) => r.presentFrom, cell: (r) => (r.presentFrom ? `${r.presentFrom}–${r.presentTo}` : <span className="muted">—</span>) },
    hours("Giờ được tính", (r: DetailRow) => r.minutes),
    {
      label: "Không chấm công", tip: "OT đánh dấu không chấm công: phần chưa có chấm công chỉ được tính khi người quản lý duyệt",
      sort: (r) => (r.noClock && r.unclocked.length ? (r.unclockedPaid ? 2 : 1) : 0),
      cell: (r) => {
        if (!r.noClock || r.unclocked.length === 0) return <span className="muted">—</span>;
        return r.unclockedAll ? <ApproveBox row={r} /> : <span className={`chip ${r.unclockedPaid ? "ok" : "wait"}`}>{r.unclockedPaid ? "Đã duyệt phần thêm" : "Có phần chờ duyệt"}</span>;
      },
    },
    { label: "Loại ngày", cell: (r) => (r.types.length ? <span className="chips">{r.types.map((t) => <span key={t} className={`chip ${t === "holiday" ? "bad" : t === "rest" ? "wait" : "neutral"}`}>{TYPE_NAME[t]}</span>)}</span> : <span className="muted">—</span>) },
    hours("Vượt ngày", (r: DetailRow) => r.dayExcess, "Giờ vượt mốc OT trong ngày"),
    hours("Vượt tháng", (r: DetailRow) => r.monthExcess, "Giờ vượt mốc OT trong tháng"),
    hours("Vượt năm", (r: DetailRow) => r.yearExcess, "Giờ vượt mốc OT trong năm"),
    hours("Giờ chịu thuế", (r: DetailRow) => r.taxable, "Giờ vượt ít nhất một mốc; một giờ vượt nhiều mốc chỉ tính một lần"),
    money("Tiền OT (đ)", (r: DetailRow) => r.money),
    money("Tiền OT chịu thuế (đ)", (r: DetailRow) => r.taxMoney),
    {
      label: "Ghi chú", sort: (r) => r.note,
      cell: (r) => (
        <>
          <span className={r.status ? "chip bad" : "muted"}>{r.note}</span>
          {r.late && <> <span className="chip wait">Đăng ký nộp sau</span></>}
        </>
      ),
    },
  ];
}

function detailFilters(rows: DetailRow[]): Filter<DetailRow>[] {
  return [
    { label: "Lưu ý", options: () => FLAGS, test: (r, v) => detailFlag(r) === v },
    { label: "Phòng", options: () => uniq(rows, (r) => r.deptName), test: (r, v) => r.deptName === v },
    { label: "Nhân sự", options: () => [...new Map(rows.filter((r) => r.employeeId).map((r) => [String(r.employeeId), `${r.code} · ${r.name}`])).entries()], test: (r, v) => String(r.employeeId) === v },
    { label: "Loại ngày", options: () => [["ordinary", "Thường"], ["rest", "Nghỉ"], ["holiday", "Lễ"]], test: (r, v) => r.types.includes(v) },
    { label: "Có giờ chịu thuế", options: () => YES_NO, test: (r, v) => (v === "yes") === r.taxable > 0 },
    {
      label: "Kết quả", options: () => [["paid", "Được tính tiền"], ["none", "Không được tính"], ["less", "Thực tế ít hơn giờ duyệt"], ["nomatch", "Không tìm thấy nhân sự"]],
      test: (r, v) => (v === "paid" ? r.minutes > 0 : v === "none" ? r.minutes === 0 : v === "less" ? r.note === "Thực tế ít hơn giờ duyệt" : r.employeeId === 0),
    },
    { label: "Nộp đăng ký", options: () => [["late", "Nộp sau ngày OT"]], test: (r) => r.late },
  ];
}

const segmentCols: Col<SegmentRow>[] = [
  { label: "Ngày", cell: (s) => isoToVn(s.day) },
  { label: "Khung giờ", cell: (s) => BAND_NAME[s.band] as string },
  { label: "Loại ngày", cell: (s) => TYPE_NAME[s.type] as string },
  { label: "Giờ", cell: (s) => hoursText(s.minutes) },
  { label: "Hệ số", cell: (s) => coefText(s.coef) },
  { label: "Vượt ngày", cell: (s) => hoursText(s.dayExcess) },
  { label: "Vượt tháng", cell: (s) => hoursText(s.monthExcess) },
  { label: "Vượt năm", cell: (s) => hoursText(s.yearExcess) },
  { label: "Giờ chịu thuế", cell: (s) => hoursText(s.taxable) },
  { label: "Tiền OT (đ)", cell: (s) => moneyText(s.money) },
  { label: "Tiền OT chịu thuế (đ)", cell: (s) => moneyText(s.taxMoney) },
];

function RegistrationDialog({ row, hourly, onClose }: { row: DetailRow; hourly: number; onClose: () => void }) {
  return (
    <Notice title="Chi tiết tính OT" wide onClose={onClose}>
      <p>
        {row.name}{row.code && ` (${row.code}, ${row.deptName})`} · {isoToVn(row.day)}<br />
        Giờ duyệt {row.start}–{row.end} · Có mặt {row.presentFrom ? `${row.presentFrom}–${row.presentTo}` : "—"} · Giờ được tính <b>{hoursText(row.minutes)}</b> · {row.note}
      </p>
      {row.segments.length ? (
        <>
          <Plain label="Chi tiết theo khung giờ" cols={segmentCols} rows={row.segments} />
          <p className="cnote">Tiền OT = giờ × hệ số × lương giờ ({row.employeeId ? moneyText(hourly) : "—"} đ), làm tròn đến đồng theo từng khung giờ. Giờ chịu thuế là giờ vượt mốc ngày, tháng hoặc năm tại thời điểm đó; một giờ vượt nhiều mốc chỉ tính một lần.</p>
        </>
      ) : <p className="muted">Lần OT này không có giờ nào được tính tiền.</p>}
    </Notice>
  );
}

const unregisteredCols: Col<UnregisteredRow>[] = [
  { label: "Mã NV", cell: (u) => u.code }, { label: "Họ và Tên", cell: (u) => u.name }, { label: "Ngày", cell: (u) => isoToVn(u.day) },
  { label: "Có mặt", cell: (u) => `${u.from}–${u.to}` }, { label: "Giờ ngoài giờ", cell: (u) => hoursText(u.minutes) },
];

/** "Tính OT": the totals, the data-quality findings and the two tables (per person, per registration). */
export function Calculation({ tab, initial }: { tab: "tinh-ot" | "tinh-ot-chi-tiet" | "tinh-ot-phong"; initial: Record<string, string> }) {
  const app = useApp();
  const { report } = app;
  const boot = useData();
  const [viewing, setViewing] = useState<DetailRow | null>(null);
  const [person, setPerson] = useState<SummaryRow | null>(null);
  const [unregistered, setUnregistered] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const details = useMemo(() => report?.details ?? [], [report?.details]);
  const cols = useMemo(() => detailCols(setAdding), []);
  const filters = useMemo(() => detailFilters(details), [details]);
  const monthCap = boot.rules.monthCapHours;
  const sumFilters = useMemo(() => summaryFilters(report?.summary ?? [], monthCap), [report?.summary, monthCap]);
  const summaryCols = useMemo(() => [...baseSummaryCols, capColumn(monthCap), noteColumn(monthCap)], [monthCap]);
  const [, refresh] = useState(0);
  const near = (report?.summary ?? []).filter((r) => capShare(r.minutes, monthCap) >= NEAR_CAP).length;
  useMemo(() => {
    if (initial.emp || initial.kq || initial.late) showFiltered("tinh-ot-chi-tiet", { "Nhân sự": initial.emp, "Kết quả": initial.kq, "Nộp đăng ký": initial.late === "1" ? "late" : undefined });
  }, [initial.emp, initial.kq, initial.late]);

  const q = report?.quality;
  const items: [number, string, () => void, string][] = q
    ? [
        [q.noSalary, "nhân sự chưa có lương", () => go("nhan-su", { salary: "none" }), "Xem"],
        [q.unmatched, "đăng ký OT không khớp nhân sự", () => go("tinh-ot-chi-tiet", { kq: "nomatch" }), "Xem"],
        [q.unregistered, "lượt có mặt ngoài giờ mà không đăng ký OT (không tính tiền)", () => setUnregistered(true), "Xem danh sách"],
        [q.late, "đăng ký nộp sau ngày OT", () => go("tinh-ot-chi-tiet", { late: "1" }), "Xem"],
        [near, `người đã dùng từ ${NEAR_CAP * 100}% mốc OT tháng (${monthCap} giờ)`, () => { showFiltered("tinh-ot", { "Mốc tháng": "near" }); go("tinh-ot"); refresh((n) => n + 1); }, "Xem"],
      ]
    : [];
  const open = items.filter((i) => i[0] > 0);
  const hasData = report !== null && report.month !== 0;
  const missingFile = !boot.files.ot.loaded ? "Duyệt OT" : !boot.files.bcc.loaded ? "Chấm công" : "";
  // Both files are there, but one has nothing of the month being viewed: the two files are of different periods.
  const missingMonth = !hasData || missingFile ? "" : !boot.files.ot.months.includes(report.month) ? "Duyệt OT" : !boot.files.bcc.months.includes(report.month) ? "Chấm công" : "";
  const hourlyOf = (id: number) => report?.summary.find((s) => s.employeeId === id)?.hourly ?? 0;
  const monthText = report ? `${report.month % 100}/${Math.floor(report.month / 100)}` : "";

  // The Excel export follows the filters of the table on screen: everyone when nothing is filtered, otherwise only those shown.
  const exportButton = (month: number) => ({ rows, filtered }: { rows: { employeeId: number }[]; filtered: boolean }) => (
    <a className="btn" href={api.exportUrl(month, filtered ? [...new Set(rows.map((r) => r.employeeId))] : undefined)} download><Icon name="dl" />{filtered ? "Xuất Excel (đang lọc)" : "Xuất Excel"}</a>
  );
  return (
    <>
      <Head title="Tính OT" sub="Tiền OT và tiền OT chịu thuế của từng nhân sự, tính từ file đăng ký OT, file chấm công và các thiết lập." />
      {boot.months.length > 0 && (
        <label className="mselect">
          Tháng
          <select aria-label="Tháng đang xem" value={app.month} onChange={(e) => app.setMonth(Number(e.target.value))}>
            {boot.months.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
      )}
      {hasData && report ? (
        <>
          <Kpis {...report.kpi} period={`trong tháng ${monthText}`} />
          {missingFile && <div className="alert info" role="status">Chưa có file {missingFile}, nên kết quả chưa đầy đủ.</div>}
          {missingMonth && <div className="alert info" role="status">File {missingMonth} chưa có dòng nào của tháng {monthText}: hai file có thể thuộc hai kỳ khác nhau, nên kết quả tháng này chưa đầy đủ.</div>}
          {report.firstDay && <div className="note">Lũy kế năm chỉ tính từ dữ liệu đã nạp (từ {isoToVn(report.firstDay)}), nên mốc {boot.rules.yearCapHours} giờ/năm có thể chạm muộn hơn thực tế.</div>}
          <div className={`quality ${open.length ? "warn" : "ok"}`} role="status">
            <b>{open.length ? "Cần kiểm tra" : "Không có vấn đề cần kiểm tra"}</b>
            {open.map(([n, text, action, label]) => <span className="q" key={text}>{n} {text} <button className="link" type="button" onClick={action}>{label}</button></span>)}
          </div>
        </>
      ) : (
        <div className="alert info" role="status">Chưa có dữ liệu để tính. Hãy chọn file Excel ở màn hình Duyệt OT và Chấm công, hoặc nạp dữ liệu mẫu ở màn hình Dữ liệu.</div>
      )}
      <CalcTabs tab={tab} />
      {hasData && report && (
        <section className="card">
          {tab === "tinh-ot" && <Table id="tinh-ot" label="Tổng hợp theo người" cols={summaryCols} rows={report.summary} rowKey={(r) => String(r.employeeId)} text={(r) => `${r.code} ${r.name} ${r.deptName}`} filters={sumFilters} chooser pin={3} toolbar={exportButton(report.month)} onRowClick={setPerson} rowClass={(r) => (summaryFlag(r, monthCap) ? `flag-${summaryFlag(r, monthCap)}` : "")} legend={flagLegend} />}
          {tab === "tinh-ot-phong" && <DepartmentOt rows={report.summary} />}
          {tab === "tinh-ot-chi-tiet" && (
            <Table id="tinh-ot-chi-tiet" label="Chi tiết từng lần OT" cols={cols} rows={details} rowKey={(r) => String(r.index)} text={(r) => (r.employeeId ? `${r.code} ${r.name} ${r.deptName}` : r.name)} filters={filters} chooser hidden={["Phòng"]} pin={3} toolbar={exportButton(report.month)} onRowClick={setViewing} rowClass={(r) => [detailFlag(r) ? `flag-${detailFlag(r)}` : "", r.unclockedPaid ? "approved" : ""].filter(Boolean).join(" ")} under={(r) => (r.noClock && r.unclocked.length > 0 && !r.unclockedAll ? <UnclockedRow row={r} /> : null)} legend={flagLegend} />
          )}
        </section>
      )}
      {person && report && <PersonOt row={person} details={details} employee={boot.employees.find((e) => e.id === person.employeeId)} rules={boot.rules} month={monthText} onClose={() => setPerson(null)} />}
      {viewing && <RegistrationDialog row={viewing} hourly={hourlyOf(viewing.employeeId)} onClose={() => setViewing(null)} />}
      {unregistered && report && (
        <Notice title="Có mặt ngoài giờ, không đăng ký OT" wide onClose={() => setUnregistered(false)}>
          <p>Các lượt này không được tính tiền vì không có đăng ký OT được duyệt.</p>
          {report.unregistered.length ? <Plain label="Có mặt ngoài giờ" cols={unregisteredCols} rows={report.unregistered} /> : <p className="muted">Không có.</p>}
        </Notice>
      )}
      {adding !== null && <EmployeeDialog employee={null} prefill={adding} onClose={() => setAdding(null)} />}
    </>
  );
}
