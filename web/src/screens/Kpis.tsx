import { hoursText, moneyText } from "../lib/format";

/** The four totals at the top of the calculation; `period` says what they cover, for example "trong tháng 11/2026". */
export function Kpis({ minutes, money, taxable, taxMoney, period }: { minutes: number; money: number; taxable: number; taxMoney: number; period: string }) {
  return (
    <div className="kpis">
      {[
        ["Giờ OT được tính", hoursText(minutes), `giờ ${period}`],
        ["Tiền OT", `${moneyText(money)} đ`, "tổng của mọi nhân sự"],
        ["Giờ OT chịu thuế", hoursText(taxable), "giờ vượt mốc ngày, tháng hoặc năm"],
        ["Tiền OT chịu thuế", `${moneyText(taxMoney)} đ`, "phần chịu thuế của tiền OT"],
      ].map(([l, v, s]) => <div className="kpi" key={l}><span>{l}</span><b>{v}</b><small>{s}</small></div>)}
    </div>
  );
}
