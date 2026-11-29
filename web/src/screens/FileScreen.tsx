import { type DragEvent, useEffect, useMemo, useRef, useState } from "react";
import { Confirm, Findings, Notice } from "../components/Dialog";
import { RowActions } from "../components/RowActions";
import { Head, IconButton, Table } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { attendanceVisible, columnTypes } from "../lib/columns";
import { fileProblems, readSheet } from "../lib/excel";
import { sha256Hex } from "../lib/hash";
import { downloadTemplate } from "../lib/templates";
import { type CellType, cellText, deptKey, fold, serialIso, timestampText } from "../lib/format";
import { go } from "../lib/route";
import { type Col, type Filter, showFiltered, uniq } from "../lib/tableLogic";
import { useApp, useData } from "../state/AppState";
import { DepartmentDialog } from "./Departments";
import { ImportHistory } from "./ImportHistory";
import { ImportTally } from "./ImportTally";
import { RowConflict } from "./RowConflict";
import { RowDetail } from "./RowDetail";
import { RowEdit } from "./RowEdit";
import { EmployeeDialog } from "./People";
import type { DepartmentView, Employee, FileData, FileKind, ImportBatch, ImportResult, Row, RowConflict as Conflict } from "../types";

const TITLES: Record<FileKind, { title: string; sub: string; part: "ot" | "bcc" }> = {
  ot: { title: "Duyệt OT", sub: "Danh sách đăng ký OT đã duyệt, đúng như trong file.", part: "ot" },
  bcc: { title: "Chấm công", sub: "Chấm công từng ngày, đúng như trong file.", part: "bcc" },
};
const EMPTY: FileData = { rows: [], ids: [], batchIds: [], batches: [], conflicts: [] };
/** Columns the file does not have: they stay visible whatever the person hides. */
const KEPT = ["#", "Lần nhập", "Đối chiếu", "Thao tác"];
type Origin = { id: number; batch: number };
const GROUP = 54; // the department heading the attendance row sat under, kept after the 54 columns

const chip = (text: string) => <span className={`chip ${text === "Đã duyệt" ? "ok" : text === "Từ chối" ? "bad" : "wait"}`}>{text}</span>;

/** What the columns need to know about the people and departments, and how to add one that is missing. */
export interface Lookup {
  person: (row: Row) => Employee | undefined;
  hasDept: (unit: string) => boolean;
  addPerson: (row: Row) => void;
  addDept: (unit: string) => void;
}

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
      text: (r) => cellText(type, cellOf(r, i)),
      cls: type === "num" ? "num" : undefined,
      sort: type === "text" ? (r) => String(cellOf(r, i)) : (r) => (cellOf(r, i) === "" ? -1e15 : (cellOf(r, i) as number)),
      cell: (r) => {
        const text = cellText(type, cellOf(r, i));
        if (label === "Trạng thái") return chip(text);
        if (label === "Họ và Tên") {
          const e = lookup.person(r);
          return e ? <button className="link plain" type="button" onClick={() => go("tinh-ot-chi-tiet", { emp: String(e.id) })}>{text}</button> : <>{text} <IconButton label={`Thêm nhân sự ${text}`} icon="add" onClick={() => lookup.addPerson(r)} /></>;
        }
        if (label === "Đơn Vị" && text && !lookup.hasDept(text)) return <>{text} <IconButton label={`Thêm phòng ban ${text}`} icon="add" onClick={() => lookup.addDept(text)} /></>;
        if (type === "num") return r[i] === 0 ? <span className="muted">0</span> : text;
        return text.length > 36 ? <span className="ell" title={text}>{text}</span> : text;
      },
    };
  };
  const rest = header.map((_h, i) => i).slice(2).map(file);
  if (kind === "ot") {
    const code = (r: Row) => lookup.person(r)?.code ?? "";
    return [file(0), { label: "Mã NV", text: (r) => code(r), note: "thêm từ Nhân sự", sort: (r) => code(r) || "~", cell: (r) => code(r) || <span className="muted">chưa có</span> }, file(1), ...rest];
  }
  return [{ label: "#", cls: "num", note: "số thứ tự", text: (_r, n) => String(n), cell: (_r, n) => String(n) }, file(0), file(1), ...rest];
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
  const [data, setData] = useState<FileData>(EMPTY);
  const [deciding, setDeciding] = useState<Conflict | null>(null);
  const [viewing, setViewing] = useState<Row | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [history, setHistory] = useState(false);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [removing, setRemoving] = useState<"selected" | "last" | null>(null);
  const { rows } = data;
  const [result, setResult] = useState<{ name: string; outcome: ImportResult; fileRows: number } | null>(null);
  const [same, setSame] = useState<{ name: string; sameAs: string; at: string } | null>(null);
  const [problems, setProblems] = useState<{ name: string; list: string[]; fileRows: number } | null>(null);
  const [over, setOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const tableId = kind === "ot" ? "duyet-ot" : "cham-cong";
  const state = boot.files[kind];
  const header = boot.columns[kind];

  useEffect(() => {
    let live = true;
    if (state.loaded) api.fileRows(kind, 0).then((r) => live && setData(r)).catch((e: unknown) => live && say(String(e)));
    else setData(EMPTY);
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
  const batchOf = useMemo(() => new Map(data.batches.map((b) => [b.id, b])), [data.batches]);
  const latest = data.batches.length ? (data.batches[data.batches.length - 1] as ImportBatch) : undefined;
  const origin = useMemo(() => new Map(rows.map((r, i) => [r, { id: data.ids[i] as number, batch: data.batchIds[i] as number }])), [rows, data.ids, data.batchIds]);
  const cols = useMemo(() => {
    const imported: Col<Row> = {
      label: "Lần nhập", text: (r) => batchOf.get((origin.get(r) as Origin).batch)?.name ?? "", sort: (r) => (origin.get(r) as Origin).batch,
      cell: (r) => {
        const b = batchOf.get((origin.get(r) as Origin).batch);
        if (!b) return <span className="muted">Trước đây</span>;
        return <span title={`Từ file ${b.name}`}>{timestampText(b.at, false)}{b.id === latest?.id && <> <span className="chip ok">Mới</span></>}</span>;
      },
    };
    const compare: Col<Row> = { label: "Đối chiếu", cell: (r) => { const c = conflictOf.get(r); return c ? <IconButton label="So sánh với file đã nhập" icon="warn" onClick={() => setDeciding(c)} /> : null; } };
    const actions: Col<Row> = { label: "Thao tác", cell: (r) => <RowActions onEdit={() => setEditing(r)} onDelete={() => setDeleting(r)} /> };
    return [...fileColumns(kind, header, lookup), imported, ...(conflictOf.size ? [compare] : []), actions];
  }, [kind, header, lookup, conflictOf, origin, batchOf, latest]);
  const hidden = useMemo(() => (kind === "bcc" ? cols.map((c) => c.label).filter((l) => !attendanceVisible.includes(l) && !KEPT.includes(l)) : []), [kind, cols]);
  const filters = useMemo<Filter<Row>[]>(() => [
    ...filtersOf(kind, header, rows),
    { label: "Đối chiếu", options: () => [["diff", "Khác file đã nhập"]], test: (r) => conflictOf.has(r) },
    { label: "Lần nhập", options: () => data.batches.map((b): [string, string] => [String(b.id), `${b.name} · ${timestampText(b.at, false)} (${b.rows} dòng)`]), test: (r, v) => String((origin.get(r) as Origin).batch) === v },
  ], [kind, header, rows, data.batches, origin, conflictOf]);

  // The people of the rows that are not in Nhân sự yet, once each, with the department the row names.
  const missing = useMemo(() => {
    const seen = new Map<string, { name: string; deptId: number }>();
    for (const r of rows) {
      const name = String(cellOf(r, 1)).trim();
      if (name === "" || lookup.person(r) || seen.has(fold(name))) continue;
      const unit = String(cellOf(r, kind === "ot" ? 3 : 54));
      seen.set(fold(name), { name, deptId: boot.departments.find((d) => deptKey(d.name) === deptKey(unit))?.id ?? 0 });
    }
    return [...seen.values()];
  }, [rows, lookup, kind, boot.departments]);
  const addMissing = async () => {
    let skipped: { name: string; reason: string }[] = [];
    let created = 0;
    const error = await app.run("Đang thêm nhân sự…", async () => {
      ({ created, skipped } = await api.createPeople(missing));
      await app.reload();
    });
    say(error || `Đã thêm ${created} nhân sự${skipped.length ? `; bỏ qua ${skipped.length} người (${skipped[0]?.reason})` : ""}.`);
  };
  const [, refresh] = useState(0);
  const showDifferent = () => {
    setResult(null);
    showFiltered(tableId, { "Đối chiếu": "diff" });
    refresh((n) => n + 1);
  };

  const removeBatch = async (batch: ImportBatch) => {
    const error = await app.run("Đang xóa…", async () => { await api.deleteBatch(kind, batch.id); await app.reload(); });
    say(error || `Đã xóa ${batch.rows} dòng của lần nhập “${batch.name}”.`, error ? undefined : undo);
  };
  const removeOne = async () => {
    const row = deleting as Row;
    setDeleting(null);
    const error = await app.run("Đang xóa…", async () => { await api.deleteRows(kind, [(origin.get(row) as Origin).id]); await app.reload(); });
    say(error || "Đã xóa dòng.", error ? undefined : undo);
  };
  const remove = async () => {
    const what = removing;
    setRemoving(null);
    let deleted = 0;
    const error = await app.run("Đang xóa…", async () => {
      deleted = what === "last" ? await api.undoImport(kind) : await api.deleteRows(kind, [...selected].map(Number));
      await app.reload();
    });
    setSelected(new Set());
    say(error || `Đã xóa ${deleted} dòng.`, error ? undefined : undo);
  };
  const undo = () => {
    void app.run("Đang hoàn tác…", async () => { await api.undelete(kind); await app.reload(); }).then((error) => say(error || "Đã hoàn tác."));
  };

  const take = async (file: File | undefined) => {
    if (!file) return;
    const early = fileProblems(file.name, file.size);
    if (early.length) return setProblems({ name: file.name, list: early, fileRows: 0 });
    let outcome: ImportResult | undefined;
    let fileRows = 0;
    const error = await app.run("Đang đọc và kiểm tra file…", async () => {
      const bytes = await file.arrayBuffer();
      const sheet = await readSheet(bytes);
      fileRows = Math.max(0, sheet.length - 1); // the heading is not a record
      outcome = await api.importFile(kind, file.name, sheet, await sha256Hex(bytes));
      await app.reload();
    });
    if (error || !outcome) return setProblems({ name: file.name, list: [error || "Không đọc được file. File có thể hỏng hoặc không phải Excel."], fileRows });
    if (outcome.sameAs) return setSame({ name: file.name, sameAs: outcome.sameAs, at: outcome.sameAt });
    if (!outcome.stored) return setProblems({ name: file.name, list: outcome.errors, fileRows });
    setResult({ name: file.name, outcome, fileRows });
  };
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files[0]);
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
            <button className="btn" type="button" onClick={() => picker.current?.click()}><Icon name="upload" />Nhập thêm file</button>
            <button className="btn" type="button" onClick={() => downloadTemplate(kind, header)}><Icon name="dl" />Tải file mẫu</button>
            <button className="btn" type="button" onClick={() => setHistory(true)}><Icon name="chamcong" />Lịch sử nhập</button>
            <button className="btn danger" type="button" disabled={latest === undefined} onClick={() => setRemoving("last")}><Icon name="del" />Xóa lần nhập vừa rồi</button>
          </div>
        ) : (
          <div className={`drop${over ? " over" : ""}`} onDragEnter={(e) => { e.preventDefault(); setOver(true); }} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
            <div className="fileicon"><Icon name="file" /></div>
            <h3>Kéo thả file Excel vào đây</h3>
            <p>Nhận .xls, .xlsx, .xlsm và .xlsb. Hệ thống kiểm tra file trước khi nhập.</p>
            <button className="btn primary" type="button" onClick={() => picker.current?.click()}><Icon name="upload" />Chọn file</button>
            <button className="btn" type="button" onClick={() => downloadTemplate(kind, header)}><Icon name="dl" />Tải file mẫu</button>
            <button className="btn" type="button" onClick={() => void sample()}><Icon name="data" />Dùng dữ liệu mẫu</button>
          </div>
        )}
        <input ref={picker} type="file" hidden accept=".xls,.xlsx,.xlsm,.xlsb" aria-label="Chọn file Excel" onChange={(e) => { void take(e.target.files?.[0]); e.target.value = ""; }} />
      </section>
      {state.loaded && (
        <section className="card">
          <Table
            id={tableId} exportName={tableId} label={TITLES[kind].title} cols={cols} rows={rows} rowKey={(r) => String((origin.get(r) as Origin).id)} text={(r) => r.map((c) => String(c ?? "")).join(" ")}
            filters={filters} chooser hidden={hidden} pin={3} onRowClick={setViewing} select={{ selected, onChange: (s) => setSelected(s) }}
            rowClass={(r) => [conflictOf.has(r) ? "conflict" : "", (origin.get(r) as Origin).batch === latest?.id ? "fresh" : ""].filter(Boolean).join(" ")}
            onDeleteSelected={() => setRemoving("selected")}
            toolbar={missing.length > 0 && <button className="btn" type="button" onClick={() => void addMissing()}><Icon name="add" />Thêm tất cả nhân sự chưa có ({missing.length})</button>}
            legend={(latest !== undefined || conflictOf.size > 0) && (
              <>
                {latest !== undefined && <span><i className="new" />Dòng của lần nhập vừa rồi</span>}
                {conflictOf.size > 0 && <span><i className="diff" />Khác với file đã nhập sau</span>}
              </>
            )}
          />
        </section>
      )}
      {same && (
        <Notice title="File này đã được nhập" onClose={() => setSame(null)}>
          <p>Tệp <b>{same.name}</b> giống hệt file <b>{same.sameAs}</b> đã nhập lúc {timestampText(same.at, false)}, nên không nhập lại.</p>
          <p className="hint">Muốn nhập lại, hãy xóa lần nhập đó trước.</p>
        </Notice>
      )}
      {problems && (
        <Notice title="Không thể xử lý file" onClose={() => setProblems(null)}>
          <p>Tệp: <b>{problems.name}</b>{problems.fileRows > 0 && <> · {problems.fileRows} dòng dữ liệu, <b>không dòng nào được nhập</b></>}</p>
          <Findings items={problems.list} kind="bad" title="Lỗi" />
          <p className="hint">Sửa file rồi chọn lại. Hệ thống không nhập một phần của file lỗi.</p>
        </Notice>
      )}
      {result && (
        <Notice title="Đã nhập file" onClose={() => setResult(null)}>
          <p>Tệp: <b>{result.name}</b></p>
          <p className="sec ok">File đúng cấu trúc và đã được nhập.</p>
          <ImportTally fileRows={result.fileRows} outcome={result.outcome} />
          {result.outcome.conflicts > 0 && <p className="sec warn">Các dòng khác dữ liệu đã có không được nhập. Dòng đang lưu được tô sáng trong bảng để anh so sánh và chọn giữ hay dùng dòng trong file.</p>}
          {result.outcome.created.length > 0 && <p className="sec ok">Đã tạo {result.outcome.created.length} phòng ban mới từ cột Đơn Vị: {result.outcome.created.join(", ")}.</p>}
          <Findings items={result.outcome.warnings} kind="warn" title="Cảnh báo (không chặn)" />
          {(missing.length > 0 || result.outcome.conflicts > 0) && (
            <p>
              {missing.length > 0 && <button className="btn" type="button" onClick={() => { setResult(null); void addMissing(); }}><Icon name="add" />Thêm tất cả nhân sự chưa có ({missing.length})</button>}{" "}
              {result.outcome.conflicts > 0 && <button className="btn" type="button" onClick={showDifferent}><Icon name="warn" />Xem các dòng khác biệt</button>}
            </p>
          )}
        </Notice>
      )}
      {deciding && <RowConflict kind={kind} header={header} id={deciding.id} current={rows[deciding.index] as Row} offered={deciding.offered} onClose={() => setDeciding(null)} />}
      {adding?.type === "person" && <EmployeeDialog employee={null} prefill={adding.name} prefillDept={adding.dept} onClose={() => setAdding(null)} />}
      {adding?.type === "dept" && <DepartmentDialog department={null} prefill={adding.unit} onClose={() => setAdding(null)} />}
      {editing && <RowEdit kind={kind} header={header} id={(origin.get(editing) as Origin).id} row={editing} onClose={() => setEditing(null)} />}
      {deleting && <Confirm title="Xóa dòng" onClose={() => setDeleting(null)} onYes={() => void removeOne()}>Xóa dòng này của {TITLES[kind].title}? Thao tác này không hoàn tác.</Confirm>}
      {history && <ImportHistory batches={data.batches} onRemove={(b) => void removeBatch(b)} onClose={() => setHistory(false)} />}
      {viewing && <RowDetail kind={kind} header={header} row={viewing} batch={batchOf.get((origin.get(viewing) as Origin).batch)} onClose={() => setViewing(null)} />}
      {removing && (
        <Confirm title={removing === "last" ? "Xóa lần nhập vừa rồi" : "Xóa các dòng đã chọn"} onClose={() => setRemoving(null)} onYes={() => void remove()}>
          {removing === "last" && latest
            ? `Xóa ${latest.rows} dòng của lần nhập file “${latest.name}” lúc ${timestampText(latest.at, false)}? Các dòng nhập từ trước không bị ảnh hưởng. Thao tác này không hoàn tác.`
            : `Xóa ${selected.size} dòng đã chọn của ${TITLES[kind].title}? Thao tác này không hoàn tác.`}
        </Confirm>
      )}
    </>
  );
}
