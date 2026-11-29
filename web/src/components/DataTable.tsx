import { type ReactNode, useMemo, useState } from "react";
import {
  Box, Button, Checkbox, IconButton, InputAdornment, ListItemText, Menu, MenuItem, MenuList, Paper, Select, Stack, Table, TableBody, TableCell,
  TableContainer, TableFooter, TableHead, TableRow, TableSortLabel, TextField, Tooltip, Typography,
} from "@mui/material";
import SearchIcon from "@mui/icons-material/Search";
import ViewColumnIcon from "@mui/icons-material/ViewColumn";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import {
  type Column, type Filter, type FilterValues, type SortDir, filterRows, nextSort, pageCount, pageRows, searchRows, sortRows,
} from "../lib/tableLogic";

export const PAGE_SIZES = [10, 25, 50] as const;

export interface DataTableProps<R> {
  /** Identifies the table, for accessibility. */
  label: string;
  rows: R[];
  columns: Column<R>[];
  rowKey: (row: R) => string;
  /** What the search box looks at. */
  searchText: (row: R) => string;
  filters?: Filter<R>[];
  /** How many leading columns stay in place while the others scroll. */
  pin?: number;
  /** The widths of the pinned columns, in pixels. */
  pinWidths?: number[];
  toolbar?: ReactNode;
  empty?: string;
  /** Rows the user can reach from other screens (a filter set from outside). */
  initialFilters?: FilterValues;
}

const cellSx = (pinned: boolean, left: number, head: boolean) =>
  pinned ? { position: "sticky" as const, left, zIndex: head ? 3 : 1, backgroundColor: head ? "#272727" : "background.paper" } : {};

/** One table for the whole application: search, filter row, column chooser, sort, totals and paging. */
export function DataTable<R>(props: DataTableProps<R>) {
  const { label, rows, columns, rowKey, searchText, filters = [], pin = 0, pinWidths = [], toolbar, empty = "Chưa có dữ liệu." } = props;
  const [query, setQuery] = useState("");
  const [values, setValues] = useState<FilterValues>(props.initialFilters ?? {});
  const [sort, setSort] = useState<{ id: string; dir: SortDir } | null>(null);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<number>(PAGE_SIZES[0]);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set(columns.filter((c) => c.hidden).map((c) => c.id)));
  const [chooser, setChooser] = useState<HTMLElement | null>(null);

  const shown = columns.filter((c) => !hidden.has(c.id));
  const filtered = useMemo(() => filterRows(searchRows(rows, query, searchText), filters, values), [rows, query, searchText, filters, values]);
  const sorted = useMemo(() => sortRows(filtered, columns.find((c) => c.id === sort?.id), sort?.dir ?? "asc"), [filtered, columns, sort]);
  const pages = pageCount(sorted.length, size);
  const current = Math.min(page, pages - 1);
  const visible = pageRows(sorted, current, size);
  const hasTotals = shown.some((c) => c.total);
  const anyFilter = query !== "" || Object.values(values).some((v) => (typeof v === "string" ? v !== "" : v ? v.from !== "" || v.to !== "" : false));

  const setFilter = (id: string, value: FilterValues[string]) => {
    setValues((v) => ({ ...v, [id]: value }));
    setPage(0);
  };
  const clear = () => {
    setQuery("");
    setValues({});
    setPage(0);
  };
  const offsets = shown.map((_c, i) => pinWidths.slice(0, i).reduce((a, b) => a + b, 0));

  return (
    <Paper variant="outlined">
      <Stack direction="row" sx={{ p: 3, gap: 3, alignItems: "center", flexWrap: "wrap" }}>
        <TextField
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Tìm kiếm"
          slotProps={{
            htmlInput: { "aria-label": `Tìm trong ${label}` },
            input: { startAdornment: (<InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>) },
          }}
          sx={{ width: 260 }}
        />
        {filters.map((f) =>
          f.kind === "select" ? (
            <Select
              key={f.id}
              displayEmpty
              value={typeof values[f.id] === "string" ? (values[f.id] as string) : ""}
              onChange={(e) => setFilter(f.id, e.target.value)}
              inputProps={{ "aria-label": f.label }}
              sx={{ minWidth: 150, height: 36 }}
            >
              <MenuItem value="">{f.label}: tất cả</MenuItem>
              {f.options(rows).map(([value, text]) => (
                <MenuItem key={value} value={value}>{text}</MenuItem>
              ))}
            </Select>
          ) : (
            <Stack key={f.id} direction="row" sx={{ gap: 1, alignItems: "center" }}>
              <Typography variant="body2" color="text.secondary">{f.label}</Typography>
              {(["from", "to"] as const).map((end) => (
                <TextField
                  key={end}
                  type="date"
                  value={(typeof values[f.id] === "object" ? (values[f.id] as { from: string; to: string })[end] : "") ?? ""}
                  onChange={(e) => {
                    const current = typeof values[f.id] === "object" ? (values[f.id] as { from: string; to: string }) : { from: "", to: "" };
                    setFilter(f.id, { ...current, [end]: e.target.value });
                  }}
                  slotProps={{ htmlInput: { "aria-label": `${f.label} ${end === "from" ? "từ" : "đến"}` } }}
                  sx={{ width: 150 }}
                />
              ))}
            </Stack>
          ),
        )}
        {anyFilter && <Button onClick={clear}>Xóa bộ lọc</Button>}
        <Box sx={{ flex: 1 }} />
        {toolbar}
        <Tooltip title="Chọn cột hiển thị">
          <IconButton aria-label="Chọn cột hiển thị" onClick={(e) => setChooser(e.currentTarget)}>
            <ViewColumnIcon />
          </IconButton>
        </Tooltip>
        <Menu anchorEl={chooser} open={chooser !== null} onClose={() => setChooser(null)}>
          <MenuList dense sx={{ maxHeight: 360 }}>
            {columns.map((c, i) => (
              <MenuItem
                key={c.id}
                disabled={i < pin}
                onClick={() => setHidden((h) => { const n = new Set(h); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
              >
                <Checkbox edge="start" checked={!hidden.has(c.id)} tabIndex={-1} disableRipple size="small" />
                <ListItemText primary={c.label} />
              </MenuItem>
            ))}
          </MenuList>
        </Menu>
      </Stack>
      <TableContainer sx={{ maxHeight: "60vh" }}>
        <Table stickyHeader size="small" aria-label={label}>
          <TableHead>
            <TableRow>
              {shown.map((c, i) => (
                <TableCell key={c.id} align={c.align} sx={{ whiteSpace: "nowrap", ...cellSx(i < pin, offsets[i] ?? 0, true) }} sortDirection={sort?.id === c.id ? sort.dir : false}>
                  <Tooltip title={c.tip ?? ""}>
                    <TableSortLabel active={sort?.id === c.id} direction={sort?.id === c.id ? sort.dir : "asc"} onClick={() => setSort((s) => nextSort(s, c.id))}>
                      {c.label}
                    </TableSortLabel>
                  </Tooltip>
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {visible.length === 0 && (
              <TableRow>
                <TableCell colSpan={Math.max(1, shown.length)} sx={{ color: "text.secondary" }}>{rows.length === 0 ? empty : "Không có dòng nào khớp bộ lọc."}</TableCell>
              </TableRow>
            )}
            {visible.map((row) => (
              <TableRow key={rowKey(row)} hover>
                {shown.map((c, i) => (
                  <TableCell key={c.id} align={c.align} sx={{ whiteSpace: "nowrap", ...cellSx(i < pin, offsets[i] ?? 0, false) }}>
                    {c.render ? c.render(row) : String(c.value(row))}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
          {hasTotals && (
            <TableFooter>
              <TableRow>
                {shown.map((c, i) => (
                  <TableCell key={c.id} align={c.align} sx={{ fontWeight: 500, position: "sticky", bottom: 0, left: i < pin ? offsets[i] : undefined, backgroundColor: "#272727", whiteSpace: "nowrap", zIndex: i < pin ? 3 : 2 }}>
                    {i === 0 ? "Tổng" : c.total?.(sorted)}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </TableContainer>
      <Stack direction="row" sx={{ p: 2, gap: 3, alignItems: "center", justifyContent: "flex-end" }}>
        <Typography variant="body2" color="text.secondary">Số dòng mỗi trang</Typography>
        <Select value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(0); }} inputProps={{ "aria-label": "Số dòng mỗi trang" }} sx={{ height: 32 }}>
          {PAGE_SIZES.map((n) => (<MenuItem key={n} value={n}>{n}</MenuItem>))}
        </Select>
        <Typography variant="body2" color="text.secondary">
          {sorted.length === 0 ? "0" : `${current * size + 1}–${Math.min(sorted.length, current * size + size)}`} / {sorted.length}
        </Typography>
        <IconButton aria-label="Trang trước" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeftIcon /></IconButton>
        <IconButton aria-label="Trang sau" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}><ChevronRightIcon /></IconButton>
      </Stack>
    </Paper>
  );
}
