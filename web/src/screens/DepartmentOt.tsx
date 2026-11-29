import { useMemo } from "react";
import { Table } from "../components/Table";
import { hoursText, moneyText } from "../lib/format";
import type { Col } from "../lib/tableLogic";
import type { SummaryRow } from "../types";

interface DepartmentTotal {
  name: string;
  people: number;
  withOt: number;
  minutes: number;
  taxable: number;
  money: number;
  taxMoney: number;
}

/** Adds up the rows of the people by department; people without one are counted together. */
export function byDepartment(rows: SummaryRow[]): DepartmentTotal[] {
  const out = new Map<string, DepartmentTotal>();
  for (const r of rows) {
    const name = r.deptName || "Chưa thuộc phòng nào";
    const t = out.get(name) ?? { name, people: 0, withOt: 0, minutes: 0, taxable: 0, money: 0, taxMoney: 0 };
    t.people += 1;
    t.withOt += r.minutes > 0 ? 1 : 0;
    t.minutes += r.minutes;
    t.taxable += r.taxable;
    t.money += r.money;
    t.taxMoney += r.taxMoney;
    out.set(name, t);
  }
  return [...out.values()];
}

const sum = (rows: DepartmentTotal[], f: (r: DepartmentTotal) => number) => rows.reduce((a, r) => a + f(r), 0);
const cols: Col<DepartmentTotal>[] = [
  { label: "#", cls: "num", cell: (_r, n) => String(n) },
  { label: "Phòng", sort: (r) => r.name, cell: (r) => r.name },
  { label: "Số nhân sự", cls: "num", sort: (r) => r.people, cell: (r) => r.people, total: (rows) => sum(rows, (r) => r.people) },
  { label: "Số người có OT", cls: "num", sort: (r) => r.withOt, cell: (r) => r.withOt, total: (rows) => sum(rows, (r) => r.withOt) },
  { label: "Giờ OT được tính", cls: "num", sort: (r) => r.minutes, cell: (r) => hoursText(r.minutes), total: (rows) => hoursText(sum(rows, (r) => r.minutes)) },
  { label: "Giờ chịu thuế", cls: "num", sort: (r) => r.taxable, cell: (r) => hoursText(r.taxable), total: (rows) => hoursText(sum(rows, (r) => r.taxable)) },
  { label: "Tiền OT (đ)", cls: "num", sort: (r) => r.money, cell: (r) => moneyText(r.money), total: (rows) => moneyText(sum(rows, (r) => r.money)) },
  { label: "Tiền OT chịu thuế (đ)", cls: "num", sort: (r) => r.taxMoney, cell: (r) => moneyText(r.taxMoney), total: (rows) => moneyText(sum(rows, (r) => r.taxMoney)) },
];

/** The month's calculation added up by department. */
export function DepartmentOt({ rows }: { rows: SummaryRow[] }) {
  const totals = useMemo(() => byDepartment(rows), [rows]);
  return <Table id="tinh-ot-phong" label="Theo phòng ban" cols={cols} rows={totals} rowKey={(r) => r.name} text={(r) => r.name} />;
}
