import type { Col } from "../lib/tableLogic";

/** A plain table inside a dialog, drawn like every other table but without search or paging. */
export function Plain<R>({ label, cols, rows }: { label: string; cols: Col<R>[]; rows: R[] }) {
  return (
    <div className="tablewrap">
      <table aria-label={label}>
        <thead><tr>{cols.map((c) => <th key={c.label}><span className="plain">{c.label}</span></th>)}</tr></thead>
        <tbody>{rows.map((r, n) => <tr key={n}>{cols.map((c) => <td key={c.label}>{c.cell(r, n + 1)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
