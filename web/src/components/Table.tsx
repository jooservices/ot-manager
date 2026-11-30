import { Fragment, type CSSProperties, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Icon, type IconName } from "../icons";
import { csvOf, saveText } from "../lib/csv";
import { DateField } from "./DateField";
import {
  type Col, type DateRange, type Filter, type FilterValues, filterActive, filterRows, isDateFilter, nextSort, pageCount, pageRows, rememberSize, searchRows, sortRows, tableState,
} from "../lib/tableLogic";

/** True for what has its own click inside a row: a button, a link or a form control. */
const isControl = (target: EventTarget): boolean => target instanceof Element && target.closest("button, a, input, select, label") !== null;

/** "All rows on one page". */
export const PAGE_ALL = 1_000_000;
export const PAGE_SIZES = [10, 25, 50, 100, 200, PAGE_ALL] as const;

export interface Selection {
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
}

export interface TableProps<R> {
  /** Identifies the table: its search, filters, sort and columns are remembered under this name. */
  id: string;
  label: string;
  cols: Col<R>[];
  rows: R[];
  rowKey: (row: R) => string;
  /** What the search box looks at. */
  text: (row: R) => string;
  filters?: Filter<R>[];
  /** How many leading columns stay in place while the others scroll. */
  pin?: number;
  pinW?: [number, number];
  /** Shows the column chooser; `hidden` lists the columns that start hidden. */
  chooser?: boolean;
  hidden?: string[];
  /** Extra buttons next to the search; a function receives the rows the table shows after its search and filters. */
  toolbar?: ReactNode | ((view: { rows: R[]; filtered: boolean }) => ReactNode);
  rowClass?: (row: R) => string;
  /** Adds a checkbox to each row (in the first column) and one in the header that selects every filtered row. */
  select?: Selection;
  /** Makes each row open something when it is clicked (or when Enter is pressed on it). Controls inside the row keep their own click. */
  onRowClick?: (row: R) => void;
  /** Adds an export button that saves the filtered rows as a CSV file of this name (without the extension). */
  exportName?: string;
  /** Adds the delete button for the selected rows at the right end of the toolbar; it is there from the start and gray until a row is selected. */
  onDeleteSelected?: () => void;
  /** A note shown at the left of the footer, next to the page size. */
  legend?: ReactNode;
  /** A row of its own shown under a row of the table, across all its columns; nothing is shown when it returns null. */
  under?: (row: R) => ReactNode;
}

/** One table for the whole application: search, filter row, column chooser, sort, totals, paging. */
export function Table<R>(props: TableProps<R>) {
  const { id, label, cols, rows, rowKey, text, filters = [], pin = 0, pinW = [56, 96], chooser, hidden = [], toolbar, rowClass, select, onRowClick, exportName, onDeleteSelected, legend, under } = props;
  const state = tableState(id);
  const [, redraw] = useState(0);
  const update = (patch: Partial<typeof state>) => {
    Object.assign(state, patch);
    if (patch.size !== undefined) rememberSize(id, patch.size);
    redraw((n) => n + 1);
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => !menu.current?.contains(e.target as Node) && setMenuOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuOpen]);

  const defaultCols = useMemo(() => cols.map((c) => c.label).filter((l) => !hidden.includes(l)), [cols, hidden]);
  const chosen = new Set(state.cols ?? defaultCols);
  const visible = cols.map((_c, i) => i).filter((i) => !chooser || i < pin || chosen.has(cols[i]?.label as string));

  const found = useMemo(() => filterRows(searchRows(rows, state.q.trim(), text), filters, state.f), [rows, state.q, state.f, text, filters]);
  const sorted = useMemo(() => sortRows(found, state.sort >= 0 ? cols[state.sort]?.sort : undefined, state.dir), [found, state.sort, state.dir, cols]);
  const pages = pageCount(sorted.length, state.size);
  const page = Math.min(state.page, pages - 1);
  const shown = pageRows(sorted, page, state.size);
  const hasTotals = cols.some((c) => c.total);
  const pc = (k: number) => (k < pin ? `pin${k + 1}` : "");
  const cls = (...names: (string | undefined)[]) => names.filter(Boolean).join(" ");
  const anyFilter = state.q !== "" || Object.values(state.f).some(filterActive);

  const setFilter = (name: string, value: string | DateRange) => update({ f: { ...state.f, [name]: value }, page: 0 });
  const toggle = (label: string) => update({ cols: chosen.has(label) ? [...chosen].filter((l) => l !== label) : [...chosen, label] });

  const exportCsv = () => {
    const exported = visible.map((i) => cols[i] as Col<R>).filter((c) => c.text);
    saveText(`${exportName}.csv`, csvOf([exported.map((c) => c.label), ...sorted.map((r, n) => exported.map((c) => (c.text as NonNullable<Col<R>["text"]>)(r, n + 1)))]));
  };
  const rowKeys = sorted.map(rowKey);
  const pageKeys = shown.map(rowKey);
  const pageSelected = pageKeys.length > 0 && pageKeys.every((k) => select?.selected.has(k));
  const everySelected = rowKeys.length > 0 && rowKeys.every((k) => select?.selected.has(k));
  const togglePage = () => {
    const next = new Set(select?.selected);
    for (const k of pageKeys) if (pageSelected) next.delete(k); else next.add(k);
    select?.onChange(next);
  };
  const toggleRow = (k: string) => {
    const next = new Set(select?.selected);
    if (!next.delete(k)) next.add(k);
    select?.onChange(next);
  };

  return (
    <>
      <div className="toolbar">
        <label className="search">
          <Icon name="search" />
          <input type="search" placeholder="Tìm kiếm" autoComplete="off" aria-label={`Tìm trong ${label}`} value={state.q} onChange={(e) => update({ q: e.target.value, page: 0 })} />
        </label>
        {typeof toolbar === "function" ? toolbar({ rows: sorted, filtered: anyFilter }) : toolbar}
        {exportName && <button className="btn" type="button" onClick={exportCsv}><Icon name="dl" />Xuất CSV</button>}
        {select && onDeleteSelected && <button className="btn danger delsel" type="button" disabled={select.selected.size === 0} onClick={onDeleteSelected}><Icon name="del" />Xóa đã chọn ({select.selected.size})</button>}
        {chooser && (
          <div className="menu-wrap" ref={menu}>
            <button className="btn" type="button" aria-expanded={menuOpen} onClick={() => setMenuOpen((o) => !o)}>
              <Icon name="cols" />Cột ({visible.length}/{cols.length})
            </button>
            {menuOpen && (
              <div className="menu" role="group" aria-label="Chọn cột hiển thị">
                <div className="acts">
                  <button className="btn" type="button" onClick={() => update({ cols: cols.map((c) => c.label) })}><Icon name="check" />Tất cả</button>
                  <button className="btn" type="button" onClick={() => update({ cols: null })}><Icon name="refresh" />Mặc định</button>
                </div>
                {cols.map((c, i) => (
                  <label key={c.label}>
                    <input type="checkbox" checked={i < pin || chosen.has(c.label)} disabled={i < pin} onChange={() => toggle(c.label)} /> {c.label}
                    {c.note && <small className="muted"> ({c.note})</small>}
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {filters.length > 0 && (
        <div className="filters">
          <span className="flabel">Bộ lọc</span>
          {filters.map((f) => {
            const v = state.f[f.label];
            if (isDateFilter(f)) {
              const range = typeof v === "object" ? v : { a: "", b: "" };
              return (
                <label className="inline" key={f.label}>
                  {f.label} từ <DateField className="cellin" label={`${f.label} từ`} value={range.a} onChange={(a) => setFilter(f.label, { ...range, a })} />
                  đến <DateField className="cellin" label={`${f.label} đến`} value={range.b} onChange={(b) => setFilter(f.label, { ...range, b })} />
                </label>
              );
            }
            return (
              <label className="inline" key={f.label}>
                {f.label}{" "}
                <select className="cellin wide" aria-label={f.label} value={typeof v === "string" ? v : ""} onChange={(e) => setFilter(f.label, e.target.value)}>
                  <option value="">Tất cả</option>
                  {f.options().map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                </select>
              </label>
            );
          })}
          <button className="link" type="button" onClick={() => update({ q: "", f: {}, page: 0 })} hidden={!anyFilter}>Xóa bộ lọc</button>
        </div>
      )}
      {select && pageSelected && rowKeys.length > pageKeys.length && (
        <div className="selbar" role="status">
          {everySelected ? `Đã chọn tất cả ${rowKeys.length} dòng đã lọc.` : `Đã chọn ${pageKeys.length} dòng trong trang này.`}{" "}
          {everySelected ? (
            <button className="link" type="button" onClick={() => select.onChange(new Set())}>Bỏ chọn</button>
          ) : (
            <button className="link" type="button" onClick={() => select.onChange(new Set(rowKeys))}>Chọn tất cả {rowKeys.length} dòng đã lọc</button>
          )}
        </div>
      )}
      <div className="tablewrap" style={{ "--w1": `${pinW[0]}px`, "--w2": `${pinW[1]}px` } as CSSProperties}>
        <table aria-label={label}>
          <thead>
            <tr>
              {visible.map((i, k) => {
                const c = cols[i] as Col<R>;
                const sortAttr = state.sort === i ? { "aria-sort": state.dir === 1 ? ("ascending" as const) : ("descending" as const) } : {};
                return (
                  <th key={c.label} className={cls(c.cls, pc(k))} {...sortAttr}>
                    {select && k === 0 && (
                      <span className="plain selhead">
                        <input type="checkbox" className="selall" aria-label="Chọn các dòng trong trang" checked={pageSelected} onChange={togglePage} />
                        {c.label}
                      </span>
                    )}
                    {!(select && k === 0) && c.sort && (
                      <button type="button" title={c.tip} onClick={() => update(nextSort({ sort: state.sort, dir: state.dir }, i))}>{c.label}<Icon name="up" /></button>
                    )}
                    {!(select && k === 0) && !c.sort && <span className="plain" title={c.tip}>{c.label}</span>}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, n) => (
              <Fragment key={rowKey(r)}>
              <tr
                className={cls(rowClass?.(r), onRowClick && "click") || undefined}
                tabIndex={onRowClick ? 0 : undefined}
                onClick={onRowClick && ((e) => { if (!isControl(e.target)) onRowClick(r); })}
                onKeyDown={onRowClick && ((e) => { if (e.key === "Enter" && e.target === e.currentTarget) onRowClick(r); })}
              >
                {visible.map((i, k) => {
                  const c = cols[i] as Col<R>;
                  return (
                    <td key={c.label} className={cls(c.cls, pc(k))}>
                      {select && k === 0 ? (
                        <label className="rowchk">
                          <input type="checkbox" aria-label={`Chọn dòng ${page * state.size + n + 1}`} checked={select.selected.has(rowKey(r))} onChange={() => toggleRow(rowKey(r))} />
                          {c.cell(r, page * state.size + n + 1)}
                        </label>
                      ) : (
                        c.cell(r, page * state.size + n + 1)
                      )}
                    </td>
                  );
                })}
              </tr>
              {under?.(r) && <tr className="subrow"><td colSpan={visible.length}>{under(r)}</td></tr>}
              </Fragment>
            ))}
          </tbody>
          {hasTotals && (
            <tfoot>
              <tr>
                {visible.map((i, k) => {
                  const c = cols[i] as Col<R>;
                  return <td key={c.label} className={cls(c.cls, pc(k))}>{k === 0 ? "Tổng" : c.total?.(sorted)}</td>;
                })}
              </tr>
            </tfoot>
          )}
        </table>
        {sorted.length === 0 && <div className="empty">Không có dòng nào.</div>}
      </div>
      <div className="pager">
        {legend && <span className="legend">{legend}</span>}
        <label>
          Số dòng mỗi trang{" "}
          <select aria-label="Số dòng mỗi trang" value={state.size} onChange={(e) => update({ size: Number(e.target.value), page: 0 })}>
            {PAGE_SIZES.map((n) => <option key={n} value={n}>{n === PAGE_ALL ? "Tất cả" : n}</option>)}
          </select>
        </label>
        <span className="shown">
          {sorted.length ? page * state.size + 1 : 0}–{Math.min(sorted.length, (page + 1) * state.size)} / {sorted.length} dòng
          {sorted.length !== rows.length && ` (lọc từ ${rows.length})`}
          {select && select.selected.size > 0 && ` · đã chọn ${select.selected.size}`}
        </span>
        <span className="nav2">
          <button type="button" aria-label="Trang trước" disabled={page === 0} onClick={() => update({ page: page - 1 })}><Icon name="prev" /></button>
          <button type="button" aria-label="Trang sau" disabled={page >= pages - 1} onClick={() => update({ page: page + 1 })}><Icon name="next" /></button>
        </span>
      </div>
    </>
  );
}

/** A full page of the demo: heading, optional banner, and one card with the table. */
export function Head({ title, sub }: { title: string; sub: ReactNode }) {
  return (
    <div className="head">
      <h2>{title}</h2>
      <p>{sub}</p>
    </div>
  );
}

/** An icon button, as in every table. */
export function IconButton({ label, icon, danger, onClick, disabled }: { label: string; icon: IconName; danger?: boolean; onClick: () => void; disabled?: boolean }) {
  return (
    <button className={`ibtn${danger ? " danger" : ""}`} type="button" title={label} aria-label={label} onClick={onClick} disabled={disabled}>
      <Icon name={icon} />
    </button>
  );
}

export type { FilterValues };
