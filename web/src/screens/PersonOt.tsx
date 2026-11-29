import { Notice } from "../components/Dialog";
import { Icon } from "../icons";
import { Plain } from "../components/Plain";
import { BAND_NAME, NEAR_CAP, TYPE_NAME, type PayLine, capShare, coefText, payLines } from "../lib/ot";
import { hoursText, isoToVn, moneyText, weekdayNames } from "../lib/format";
import { go } from "../lib/route";
import type { Col } from "../lib/tableLogic";
import type { DetailRow, Employee, Settings, SummaryRow } from "../types";

const lineCols = (hourly: number): Col<PayLine>[] => [
  { label: "Loại ngày", cell: (l) => TYPE_NAME[l.type] as string },
  { label: "Khung giờ", cell: (l) => BAND_NAME[l.band] as string },
  { label: "Giờ", cell: (l) => hoursText(l.minutes) },
  { label: "Hệ số", cell: (l) => coefText(l.coef) },
  { label: "Lương giờ (đ)", cell: () => moneyText(hourly) },
  { label: "Thành tiền (đ)", cell: (l) => moneyText(l.money) },
];

const registrationCols: Col<DetailRow>[] = [
  { label: "Ngày", cell: (r) => `${isoToVn(r.day)} · ${weekdayNames[r.weekday]}` },
  { label: "Giờ duyệt", cell: (r) => `${r.start}–${r.end}` },
  { label: "Có mặt", cell: (r) => (r.presentFrom ? `${r.presentFrom}–${r.presentTo}` : "—") },
  { label: "Giờ được tính", cell: (r) => hoursText(r.minutes) },
  { label: "Tiền OT (đ)", cell: (r) => moneyText(r.money) },
  { label: "Ghi chú", cell: (r) => r.note },
];

/** How the hourly pay of a person comes about. */
function hourlyText(employee: Employee | undefined, hourly: number, standardHours: number): string {
  if (employee && employee.hourly === 0 && employee.salary > 0) return `${moneyText(employee.salary)} đ lương tháng ÷ ${standardHours} giờ chuẩn = ${moneyText(hourly)} đ/giờ`;
  if (employee && employee.hourly > 0) return `${moneyText(hourly)} đ/giờ (nhập tay)`;
  return "chưa có lương nên chưa tính được tiền";
}

/** What one person earned in the month and how: hourly pay, hours by kind of day and band, coefficients, caps. */
export function PersonOt({ row, details, employee, rules, month, onClose }: {
  row: SummaryRow; details: DetailRow[]; employee: Employee | undefined; rules: Settings; month: string; onClose: () => void;
}) {
  const mine = details.filter((d) => d.employeeId === row.employeeId);
  const lines = payLines(mine);
  const open = () => { onClose(); go("tinh-ot-chi-tiet", { emp: String(row.employeeId) }); };
  return (
    <Notice title="Chi tiết tính OT" wide onClose={onClose}>
      <p>
        <b>{row.name}</b>{row.code && ` (${row.code}, ${row.deptName})`} · tháng {month}<br />
        Lương giờ: {hourlyText(employee, row.hourly, rules.standardHours)}.
      </p>
      {lines.length ? (
        <>
          <Plain label="Cách tính tiền OT" cols={lineCols(row.hourly)} rows={lines} />
          <p className="cnote">Thành tiền = giờ × hệ số × lương giờ, làm tròn đến đồng theo từng khung giờ. Tổng: <b>{hoursText(row.minutes)} giờ</b>, <b>{moneyText(row.money)} đ</b> trong {row.count} lần OT.</p>
        </>
      ) : <p className="muted">Tháng này người này không có giờ OT nào được tính tiền.</p>}
      <p className="cnote">
        Mốc OT mỗi tháng: đã dùng <b>{hoursText(row.minutes)} / {rules.monthCapHours} giờ</b> ({Math.round(capShare(row.minutes, rules.monthCapHours) * 100)}%){capShare(row.minutes, rules.monthCapHours) >= NEAR_CAP ? " — gần hoặc đã chạm mốc." : "."}
      </p>
      <p className="cnote">
        Giờ chịu thuế là giờ vượt mốc ngày ({rules.dayCapHours.ordinary} giờ ngày thường, {rules.dayCapHours.rest} giờ ngày nghỉ, {rules.dayCapHours.holiday} giờ ngày lễ),
        mốc tháng ({rules.monthCapHours} giờ) hoặc mốc năm ({rules.yearCapHours} giờ); một giờ vượt nhiều mốc chỉ tính một lần.
        Tháng này vượt ngày {hoursText(row.dayExcess)} giờ, vượt tháng {hoursText(row.monthExcess)} giờ, vượt năm {hoursText(row.yearExcess)} giờ,
        nên <b>{hoursText(row.taxable)} giờ</b> chịu thuế, tiền OT chịu thuế <b>{moneyText(row.taxMoney)} đ</b>. OT lũy kế năm: {hoursText(row.yearToDate)} giờ.
      </p>
      {mine.length > 0 && <Plain label="Các lần OT trong tháng" cols={registrationCols} rows={mine} />}
      <p className="noprint actions-row">
        {row.employeeId > 0 && <button className="link" type="button" onClick={open}>Xem từng lần OT của người này</button>}
        <button className="btn" type="button" onClick={() => window.print()}><Icon name="dl" />In phiếu</button>
      </p>
    </Notice>
  );
}
