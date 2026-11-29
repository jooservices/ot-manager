import { type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { Confirm, Findings, Notice } from "../components/Dialog";
import { Head, IconButton, Table } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { attendanceVisible, columnTypes } from "../lib/columns";
import { fileProblems, readSheet } from "../lib/excel";
import { type CellType, cellText, deptKey, fold, serialIso } from "../lib/format";
import { go } from "../lib/route";
import { type Col, type Filter, uniq } from "../lib/tableLogic";
import { useApp, useData } from "../state/AppState";
import { DepartmentDialog } from "./Departments";
import { RowConflict } from "./RowConflict";
import { EmployeeDialog } from "./People";
import type { DepartmentView, Employee, FileData, FileKind, ImportResult, Row, RowConflict as Conflict } from "../types";

const TITLES: Record<FileKind, { title: string; sub: string; part: "ot" | "bcc" }> = {
  ot: { title: "Duyệt OT", sub: "Danh sách đăng ký OT đã duyệt, đúng như trong file.", part: "ot" },
  bcc: { title: "Chấm công", sub: "Chấm công từng ngày, đúng như trong file.", part: "bcc" },
};
const GROUP = 54; // the department heading the attendance row sat under, kept after the 54 columns

const chip = (text: string) => <span className={`chip ${text === "Đã duyệt" ? "ok" : text === "Từ chối" ? "bad" : "wait"}`}>{text}</span>;

/** What the columns need to know about the people and departments, and how to add one that is missing. */
export interface Lookup {
  person: (row: Row) => Employee | undefined;
  hasDept: (unit: string) => boolean;
  addPerson: (row: Row) => void;
  addDept: (unit: string) => void;
}

const plus = (label: string, onClick: () => void) => <button className="ibtn" type="button" title={label} aria-label={label} onClick={onClick}><Icon name="add" /></button>;

/** A cell of a row; a row shorter than the header has empty cells at the end. */
const cellOf = (r: Row, i: number) => r[i] ?? "";

/** The columns of a file as the table shows them: the columns of the file, plus the code of the person for the OT list. */
export function fileColumns(kind: FileKind, header: string[], lookup: Lookup): Col<Row>[] {
  const types = columnTypes(kind);
  const file = (i: number): Col<Row> => {
    const type = types[i] as CellType;
    const label = header[i] as string;
    return {
      label,
      cls: type === "num" ? "num" : undefined,
      sort: type === "text" ? (r) => String(cellOf(r, i)) : (r) => (cellOf(r, i) === "" ? -1e15 : (cellOf(r, i) as number)),
      cell: (r) => {
        const text = cellText(type, cellOf(r, i));
        if (label === "Trạng thái") return chip(text);
        if (label === "Họ và Tên") {
          const e = lookup.person(r);
          return e ? <button className="link plain" type="button" onClick={() => go("tinh-ot-chi-tiet", { emp: String(e.id) })}>{text}</button> : <>{text} {plus(`Thêm nhân sự ${text}`, () => lookup.addPerson(r))}</>;
        }
        if (label === "Đơn Vị" && text && !lookup.hasDept(text)) return <>{text} {plus(`Thêm phòng ban ${text}`, () => lookup.addDept(text))}</>;
        if (type === "num") return r[i] === 0 ? <span className="muted">0</span> : text;
        return text.length > 36 ? <span className="ell" title={text}>{text}</span> : text;
      },
    };
  };
  const rest = header.map((_h, i) => i).slice(2).map(file);
  if (kind === "ot") {
    const code = (r: Row) => lookup.person(r)?.code ?? "";
    return [file(0), { label: "Mã NV", note: "thêm từ Nhân sự", sort: (r) => code(r) || "~", cell: (r) => code(r) || <span className="muted">chưa có</span> }, file(1), ...rest];
  }
  return [{ label: "#", cls: "num", note: "số thứ tự", cell: (_r, n) => String(n) }, file(0), file(1), ...rest];
}

function filtersOf(kind: FileKind, header: string[], rows: Row[]): Filter<Row>[] {
  const at = (label: string) => header.indexOf(label);
  const select = (label: string, k: number): Filter<Row> => ({
    label, options: () => uniq(rows, (r) => String(r[k] ?? "")), test: (r, v) => String(r[k] ?? "") === v,
  });
  const date = (label: string, k: number): Filter<Row> => ({ label, type: "date", get: (r) => (typeof r[k] === "number" ? serialIso(r[k]) : "") });
  return kind === "ot"
    ? [select("Trạng thái", at("Trạng thái")), select("Đơn Vị", at("Đơn Vị")), select("Họ và Tên", at("Họ và Tên")), date("Ngày đăng ký", at("Ngày đăng ký"))]
    : [select("Nhóm", GROUP), select("Họ và Tên", at("Họ và Tên")), select("Ký hiệu", at("Ký hiệu")), date("Ngày", at("Ngày"))];
}

/** "Duyệt OT" and "Chấm công": the card of the file and all its rows, as in the file; the filters narrow them. */
export function FileScreen({ kind }: { kind: FileKind }) {
  const app = useApp();
  const boot = useData();
  const { say } = app;
  const [data, setData] = useState<FileData>({ rows: [], conflicts: [] });
  const [deciding, setDeciding] = useState<Conflict | null>(null);
  const { rows } = data;
  const [result, setResult] = useState<{ name: string; outcome: ImportResult } | null>(null);
  const [problems, setProblems] = useState<{ name: string; list: string[] } | null>(null);
  const [clearing, setClearing] = useState(false);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const state = boot.files[kind];
  const header = boot.columns[kind];

  useEffect(() => {
    let live = true;
    if (state.loaded) api.fileRows(kind, 0).then((r) => live && setData(r)).catch((e: unknown) => live && say(String(e)));
    else setData({ rows: [], conflicts: [] });
    return () => { live = false; };
  }, [kind, boot, state.loaded, say]);

  const [adding, setAdding] = useState<{ type: "person"; name: string; dept?: number } | { type: "dept"; unit: string } | null>(null);
  const lookup = useMemo<Lookup>(() => {
    const byName = new Map(boot.employees.map((e) => [fold(e.name), e]));
    const byCode = new Map(boot.employees.flatMap((e) => [e.code, ...e.oldCodes].map((c): [string, Employee] => [c, e])));
    const deptOfUnit = (row: Row) => boot.departments.find((d: DepartmentView) => deptKey(d.name) === deptKey(String(cellOf(row, 3))))?.id;
    return {
      person: (r) => (kind === "ot" ? byName.get(fold(String(cellOf(r, 1)))) : byCode.get(String(cellOf(r, 0)))),
      hasDept: (unit) => boot.departments.some((d) => deptKey(d.name) === deptKey(unit)),
      addPerson: (r) => setAdding({ type: "person", name: String(cellOf(r, 1)), dept: kind === "ot" ? deptOfUnit(r) : undefined }),
      addDept: (unit) => setAdding({ type: "dept", unit }),
    };
  }, [kind, boot.employees, boot.departments]);
  const conflictOf = useMemo(() => new Map(data.conflicts.map((c) => [rows[c.index] as Row, c])), [data.conflicts, rows]);
  const cols = useMemo(() => {
    const base = fileColumns(kind, header, lookup);
    const compare: Col<Row> = { label: "Đối chiếu", cell: (r) => { const c = conflictOf.get(r); return c ? <IconButton label="So sánh với file đã nhập" icon="warn" onClick={() => setDeciding(c)} /> : null; } };
    return conflictOf.size ? [...base, compare] : base;
  }, [kind, header, lookup, conflictOf]);
  const hidden = useMemo(() => (kind === "bcc" ? cols.map((c) => c.label).filter((l) => !attendanceVisible.includes(l) && l !== "#") : []), [kind, cols]);
  const filters = useMemo(() => filtersOf(kind, header, rows), [kind, header, rows]);
  const index = useMemo(() => new Map(rows.map((r, i) => [r, i])), [rows]);

  const take = async (file: File | undefined) => {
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
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files[0]);
  };
  const clear = async () => {
    setClearing(false);
    const error = await app.run("Đang xóa file…", async () => { await api.clearFile(kind); await app.reload(); });
    say(error || "Đã xóa file.");
  };
  const sample = async () => {
    const error = await app.run("Đang nạp dữ liệu mẫu…", async () => { await api.seed(TITLES[kind].part); await app.reload(); });
    say(error || "Đã nạp dữ liệu mẫu.");
  };

  return (
    <>
      <Head title={TITLES[kind].title} sub={`${TITLES[kind].sub} Hiện tất cả các dòng; dùng bộ lọc bên dưới để thu hẹp.`} />
      <section className="card">
        {state.loaded ? (
          <div className="filebar">
            <div className="fileicon"><Icon name="file" /></div>
            <div className="fileinfo"><b>{state.name}</b><span>{state.rows} dòng · {header.length} cột</span></div>
            <IconButton label="Nhập thêm file" icon="upload" onClick={() => picker.current?.click()} />
            <IconButton label="Xóa file" icon="del" danger onClick={() => setClearing(true)} />
          </div>
        ) : (
          <div className={`drop${over ? " over" : ""}`} onDragEnter={(e) => { e.preventDefault(); setOver(true); }} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
            <div className="fileicon"><Icon name="file" /></div>
            <h3>Kéo thả file Excel vào đây</h3>
            <p>Nhận .xls, .xlsx, .xlsm và .xlsb. Hệ thống kiểm tra file trước khi nhập.</p>
            <button className="btn primary" type="button" onClick={() => picker.current?.click()}><Icon name="upload" />Chọn file</button>
            <button className="btn" type="button" onClick={() => void sample()}>Dùng dữ liệu mẫu</button>
          </div>
        )}
        <input ref={picker} type="file" hidden accept=".xls,.xlsx,.xlsm,.xlsb" aria-label="Chọn file Excel" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      </section>
      <section className="card">
        <Table id={kind === "ot" ? "duyet-ot" : "cham-cong"} label={TITLES[kind].title} cols={cols} rows={rows} rowKey={(r) => String(index.get(r))} text={(r) => r.map((c) => String(c ?? "")).join(" ")} filters={filters} chooser hidden={hidden} pin={3} rowClass={(r) => (conflictOf.has(r) ? "conflict" : "")} />
      </section>
      {problems && (
        <Notice title="Không thể xử lý file" onClose={() => setProblems(null)}>
          <p>Tệp: <b>{problems.name}</b></p>
          <Findings items={problems.list} kind="bad" title="Lỗi" />
          <p className="hint">Sửa file rồi chọn lại. Hệ thống không nhập một phần của file lỗi.</p>
        </Notice>
      )}
      {result && (
        <Notice title="Đã nhập file" onClose={() => setResult(null)}>
          <p>Tệp: <b>{result.name}</b> · {result.outcome.count} dòng trong file</p>
          <p className="sec ok">File đúng cấu trúc và đã được nhập.</p>
          <p>{result.outcome.added} dòng mới · {result.outcome.existing} dòng đã có đúng như vậy, bỏ qua · {result.outcome.conflicts} dòng khác dữ liệu đã có.</p>
          {result.outcome.conflicts > 0 && <p className="sec warn">Các dòng khác dữ liệu đã có không được nhập. Dòng đang lưu được tô sáng trong bảng để anh so sánh và chọn giữ hay dùng dòng trong file.</p>}
          {result.outcome.created.length > 0 && <p className="sec ok">Đã tạo {result.outcome.created.length} phòng ban mới từ cột Đơn Vị: {result.outcome.created.join(", ")}.</p>}
          <Findings items={result.outcome.warnings} kind="warn" title="Cảnh báo (không chặn)" />
        </Notice>
      )}
      {deciding && <RowConflict kind={kind} header={header} id={deciding.id} current={rows[deciding.index] as Row} offered={deciding.offered} onClose={() => setDeciding(null)} />}
      {adding?.type === "person" && <EmployeeDialog employee={null} prefill={adding.name} prefillDept={adding.dept} onClose={() => setAdding(null)} />}
      {adding?.type === "dept" && <DepartmentDialog department={null} prefill={adding.unit} onClose={() => setAdding(null)} />}
      {clearing && <Confirm title="Xóa file" onClose={() => setClearing(false)} onYes={() => void clear()}>Xóa file “{state.name}” và {state.rows} dòng dữ liệu? Thao tác này không hoàn tác.</Confirm>}
    </>
  );
}
