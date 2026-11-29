import { useEffect, useMemo, useState } from "react";
import { Head, Table } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { csvOf, saveText } from "../lib/csv";
import { hoursText, monthLabel, moneyText } from "../lib/format";
import type { Col } from "../lib/tableLogic";
import { useApp, useData } from "../state/AppState";
import type { SummaryRow } from "../types";
import { CalcTabs } from "./CalcTabs";
import { Kpis } from "./Kpis";

/** One person's calculation added up over several months. */
export interface PersonTotal {
  employeeId: number;
  code: string;
  name: string;
  deptName: string;
  months: number;
  minutes: number;
  taxable: number;
  money: number;
  taxMoney: number;
}

/** Adds up the monthly summaries of every person; a person is the same one in every month by their id. */
export function addUp(months: SummaryRow[][]): PersonTotal[] {
  const out = new Map<number, PersonTotal>();
  for (const rows of months) {
    for (const r of rows) {
      const t = out.get(r.employeeId) ?? { employeeId: r.employeeId, code: r.code, name: r.name, deptName: r.deptName, months: 0, minutes: 0, taxable: 0, money: 0, taxMoney: 0 };
      t.months += r.minutes > 0 ? 1 : 0;
      t.minutes += r.minutes;
      t.taxable += r.taxable;
      t.money += r.money;
      t.taxMoney += r.taxMoney;
      out.set(r.employeeId, t);
    }
  }
  return [...out.values()];
}

const sum = (rows: PersonTotal[], f: (r: PersonTotal) => number) => rows.reduce((a, r) => a + f(r), 0);
const cols: Col<PersonTotal>[] = [
  { label: "#", cls: "num", cell: (_r, n) => String(n) },
  { label: "Mã NV", sort: (r) => r.code || "~", cell: (r) => r.code || "—" },
  { label: "Họ và Tên", sort: (r) => r.name, cell: (r) => r.name },
  { label: "Phòng", sort: (r) => r.deptName, cell: (r) => r.deptName || "—" },
  { label: "Số tháng có OT", cls: "num", sort: (r) => r.months, cell: (r) => r.months },
  { label: "Giờ OT được tính", cls: "num", sort: (r) => r.minutes, cell: (r) => hoursText(r.minutes), total: (rows) => hoursText(sum(rows, (r) => r.minutes)) },
  { label: "Giờ chịu thuế", cls: "num", sort: (r) => r.taxable, cell: (r) => hoursText(r.taxable), total: (rows) => hoursText(sum(rows, (r) => r.taxable)) },
  { label: "Tiền OT (đ)", cls: "num", sort: (r) => r.money, cell: (r) => moneyText(r.money), total: (rows) => moneyText(sum(rows, (r) => r.money)) },
  { label: "Tiền OT chịu thuế (đ)", cls: "num", sort: (r) => r.taxMoney, cell: (r) => moneyText(r.taxMoney), total: (rows) => moneyText(sum(rows, (r) => r.taxMoney)) },
];

/** "Nhiều tháng": the calculation of a range of months added up per person, for a quarter or a year. */
export function RangeOt() {
  const { say } = useApp();
  const months = useData().months;
  const sorted = useMemo(() => [...months].sort((a, b) => a - b), [months]);
  const [from, setFrom] = useState(sorted[0] ?? 0);
  const [to, setTo] = useState(sorted[sorted.length - 1] ?? 0);
  const [rows, setRows] = useState<PersonTotal[]>([]);
  const chosen = sorted.filter((m) => m >= Math.min(from, to) && m <= Math.max(from, to)).join(",");

  useEffect(() => {
    let live = true;
    Promise.all(chosen.split(",").filter(Boolean).map((m) => api.calculation(Number(m)))).then(
      (reports) => live && setRows(addUp(reports.map((r) => r.summary))),
      (e: Error) => live && say(e.message),
    );
    return () => { live = false; };
  }, [chosen, say]);

  const exportCsv = () => saveText("tinh-ot-nhieu-thang.csv", csvOf([
    ["Mã NV", "Họ và Tên", "Phòng", "Số tháng có OT", "Giờ OT được tính", "Giờ chịu thuế", "Tiền OT", "Tiền OT chịu thuế"],
    ...rows.map((r) => [r.code, r.name, r.deptName, String(r.months), hoursText(r.minutes), hoursText(r.taxable), String(r.money), String(r.taxMoney)]),
  ]));
  const pick = (value: number, set: (m: number) => void, label: string) => (
    <label className="inline">
      {label}
      <select className="cellin" aria-label={label} value={value} onChange={(e) => set(Number(e.target.value))}>
        {sorted.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
      </select>
    </label>
  );
  return (
    <>
      <Head title="Tính OT" sub="Tiền OT cộng dồn của từng nhân sự qua nhiều tháng, ví dụ một quý hoặc cả năm." />
      <Kpis minutes={sum(rows, (r) => r.minutes)} money={sum(rows, (r) => r.money)} taxable={sum(rows, (r) => r.taxable)} taxMoney={sum(rows, (r) => r.taxMoney)} period={`trong ${chosen.split(",").filter(Boolean).length} tháng đã chọn`} />
      <CalcTabs tab="tinh-ot-nhieu-thang" />
      <section className="card">
        <div className="filters">
          {pick(from, setFrom, "Từ tháng")}
          {pick(to, setTo, "Đến tháng")}
          <span className="muted">{chosen.split(",").filter(Boolean).length} tháng</span>
        </div>
        <Table
          id="tinh-ot-nhieu-thang" label="Nhiều tháng" cols={cols} rows={rows} rowKey={(r) => String(r.employeeId)} text={(r) => `${r.code} ${r.name} ${r.deptName}`}
          toolbar={<button className="btn" type="button" onClick={exportCsv}><Icon name="dl" />Xuất CSV</button>}
        />
      </section>
    </>
  );
}
