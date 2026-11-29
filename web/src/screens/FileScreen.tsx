import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { Box, Button, Chip, IconButton, Paper, Stack, Tooltip, Typography } from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import { DataTable } from "../components/DataTable";
import { Confirm, Messages, Notice } from "../components/Dialogs";
import { Page } from "../components/Page";
import { GROUP_COLUMN, attendanceVisible, columnTypes } from "../lib/columns";
import { api } from "../lib/api";
import { fileProblems, readSheet } from "../lib/excel";
import { cellText, fold, monthLabel, serialIso } from "../lib/format";
import type { Column, Filter } from "../lib/tableLogic";
import { distinct } from "../lib/tableLogic";
import { useApp } from "../state/AppState";
import type { Employee, FileKind, ImportResult, Row } from "../types";

interface FileRow {
  i: number;
  cells: Row;
}

const TITLES: Record<FileKind, { title: string; sub: string }> = {
  ot: { title: "Duyệt OT", sub: "Danh sách đăng ký OT đã duyệt, đúng như trong file." },
  bcc: { title: "Chấm công", sub: "Chấm công từng ngày, đúng như trong file." },
};

const statusChip = (text: string) => (
  <Chip size="small" label={text} color={text === "Đã duyệt" ? "success" : text === "Từ chối" ? "error" : "warning"} variant="outlined" />
);

/** The header and the rows of a file as table columns: the stored columns plus "Mã NV" (OT list) or the group (attendance). */
export function fileColumns(kind: FileKind, header: string[], people: Map<string, Employee>): Column<FileRow>[] {
  const types = columnTypes(kind);
  const named = kind === "ot" ? [...header] : [...header, GROUP_COLUMN];
  const base: Column<FileRow>[] = named.map((label, k) => ({
    id: String(k),
    label,
    align: types[k] === "num" ? "right" : "left",
    value: (r) => r.cells[k] ?? "",
    render: (r) => {
      const text = cellText(types[k] ?? "text", r.cells[k] ?? "");
      return label === "Trạng thái" ? statusChip(text) : text;
    },
    hidden: kind === "bcc" && label !== GROUP_COLUMN && !attendanceVisible.includes(label),
  }));
  const index: Column<FileRow> = { id: "#", label: "#", value: (r) => r.i + 1 };
  const codeOf = (r: FileRow) => (kind === "ot" ? (people.get(fold(String(r.cells[1] ?? "")))?.code ?? "") : String(r.cells[0] ?? ""));
  const code: Column<FileRow> = { id: "code", label: "Mã NV", value: codeOf, render: (r) => codeOf(r) || "chưa có" };
  const rest = kind === "ot" ? base.slice(1) : base.slice(2);
  return kind === "ot" ? [index, code, ...rest] : [index, ...base.slice(0, 2), ...rest];
}

function filtersOf(kind: FileKind, header: string[]): Filter<FileRow>[] {
  const select = (label: string, k: number): Filter<FileRow> => ({
    id: label, label, kind: "select",
    options: (rows) => distinct(rows, (r) => String(r.cells[k] ?? "")),
    test: (r, v) => String(r.cells[k] ?? "") === v,
  });
  const date = (label: string, k: number): Filter<FileRow> => ({ id: label, label, kind: "date", get: (r) => (typeof r.cells[k] === "number" ? serialIso(r.cells[k]) : "") });
  const at = (label: string) => header.indexOf(label);
  return kind === "ot"
    ? [select("Trạng thái", at("Trạng thái")), select("Đơn Vị", at("Đơn Vị")), select("Họ và Tên", at("Họ và Tên")), date("Ngày đăng ký", at("Ngày đăng ký"))]
    : [select(GROUP_COLUMN, header.length), select("Họ và Tên", at("Họ và Tên")), select("Ký hiệu", at("Ký hiệu")), date("Ngày", at("Ngày"))];
}

/** "Duyệt OT" and "Chấm công": the file card and the rows of the chosen month, as in the file. */
export function FileScreen({ kind }: { kind: FileKind }) {
  const app = useApp();
  const { boot, month, say } = app;
  const [rows, setRows] = useState<Row[]>([]);
  const [result, setResult] = useState<{ name: string; outcome: ImportResult } | null>(null);
  const [problems, setProblems] = useState<{ name: string; list: string[] } | null>(null);
  const [clearing, setClearing] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const state = boot?.files[kind];
  const header = boot?.columns[kind];

  useEffect(() => {
    let live = true;
    if (state?.loaded && month) api.fileRows(kind, month).then((r) => live && setRows(r)).catch((e: unknown) => live && say(String(e)));
    else setRows([]);
    return () => { live = false; };
  }, [kind, month, state?.loaded, state?.name, state?.rows, say]);

  const people = useMemo(() => new Map((boot?.employees ?? []).map((e) => [fold(e.name), e])), [boot?.employees]);
  const columns = useMemo(() => (header ? fileColumns(kind, header, people) : []), [kind, header, people]);
  const filters = useMemo(() => (header ? filtersOf(kind, header) : []), [kind, header]);
  const items = useMemo(() => rows.map((cells, i) => ({ i, cells })), [rows]);

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const early = fileProblems(file.name, file.size);
    if (early.length) return setProblems({ name: file.name, list: early });
    let outcome: ImportResult | undefined;
    const error = await app.run("Đang đọc và kiểm tra file…", async () => {
      outcome = await api.importFile(kind, file.name, await readSheet(await file.arrayBuffer()));
      await app.reload();
    });
    if (error || !outcome) return setProblems({ name: file.name, list: [error || "Không đọc được file. File có thể hỏng hoặc không phải Excel."] });
    if (!outcome.stored) return setProblems({ name: file.name, list: outcome.errors });
    setResult({ name: file.name, outcome });
  };
  const clear = async () => {
    setClearing(false);
    const error = await app.run("Đang xóa file…", async () => { await api.clearFile(kind); await app.reload(); });
    app.say(error || "Đã xóa file.");
  };
  const useSample = async () => {
    const error = await app.run("Đang nạp dữ liệu mẫu…", async () => { await api.loadSample(); await app.reload(); });
    app.say(error || "Đã nạp dữ liệu mẫu.");
  };

  return (
    <Page title={TITLES[kind].title} sub={<>{TITLES[kind].sub} Tháng đang xem: <b>{month ? monthLabel(month) : "chưa có dữ liệu"}</b> (đổi ở thanh trên).</>}>
      <Paper variant="outlined" sx={{ p: 4 }}>
        {state?.loaded ? (
          <Stack direction="row" sx={{ gap: 4, alignItems: "center" }}>
            <UploadFileIcon color="primary" fontSize="large" />
            <Box sx={{ flex: 1 }}>
              <Typography sx={{ fontWeight: 500 }}>{state.name}</Typography>
              <Typography variant="body2" color="text.secondary">{state.rows} dòng · {boot?.columns[kind].length} cột · {monthLabel(month)}: {rows.length} dòng</Typography>
            </Box>
            <Tooltip title="Thay file"><IconButton aria-label="Thay file" onClick={() => picker.current?.click()}><UploadFileIcon /></IconButton></Tooltip>
            <Tooltip title="Xóa file"><IconButton aria-label="Xóa file" color="error" onClick={() => setClearing(true)}><DeleteIcon /></IconButton></Tooltip>
          </Stack>
        ) : (
          <Stack sx={{ gap: 3, alignItems: "center", py: 6, border: 2, borderStyle: "dashed", borderColor: "divider", borderRadius: 1 }}>
            <UploadFileIcon fontSize="large" color="primary" />
            <Typography variant="h3">Chọn file Excel</Typography>
            <Typography variant="body2" color="text.secondary">Nhận .xls, .xlsx, .xlsm, .xlsb. Hệ thống kiểm tra file trước khi nhập.</Typography>
            <Stack direction="row" sx={{ gap: 3 }}>
              <Button variant="contained" startIcon={<UploadFileIcon />} onClick={() => picker.current?.click()}>Chọn file</Button>
              <Button onClick={() => void useSample()}>Dùng dữ liệu mẫu</Button>
            </Stack>
          </Stack>
        )}
        <input ref={picker} type="file" hidden accept=".xls,.xlsx,.xlsm,.xlsb" aria-label="Chọn file Excel" onChange={(e) => void choose(e)} />
      </Paper>
      {state?.loaded && (
        <DataTable key={kind} label={TITLES[kind].title} rows={items} columns={columns} filters={filters} rowKey={(r) => String(r.i)} pin={3} pinWidths={[56, 96]}
          searchText={(r) => r.cells.map((c) => String(c ?? "")).join(" ")} />
      )}
      {problems && (
        <Notice title="Không thể xử lý file" onClose={() => setProblems(null)}>
          <Typography>Tệp: <b>{problems.name}</b></Typography>
          <Messages items={problems.list} severity="error" title="Lỗi" />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 3 }}>Sửa file rồi chọn lại. Hệ thống không nhập một phần của file lỗi.</Typography>
        </Notice>
      )}
      {result && (
        <Notice title="Đã nhập file" onClose={() => setResult(null)}>
          <Typography>Tệp: <b>{result.name}</b> · {result.outcome.count} dòng dữ liệu</Typography>
          <Messages items={result.outcome.warnings} severity="warning" title="Cảnh báo (không chặn)" />
        </Notice>
      )}
      {clearing && (
        <Confirm title="Xóa file" confirm="Xóa file" danger onClose={() => setClearing(false)} onConfirm={() => void clear()}>
          Xóa file “{state?.name}” và {state?.rows} dòng dữ liệu? Thao tác này không hoàn tác.
        </Confirm>
      )}
    </Page>
  );
}
