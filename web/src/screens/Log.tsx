import { useEffect, useMemo, useState } from "react";
import { Notice } from "../components/Dialog";
import { Head, Table } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { csvOf, saveText } from "../lib/csv";
import { localDay, timestampText } from "../lib/format";
import type { Col, Filter } from "../lib/tableLogic";
import { useApp } from "../state/AppState";
import type { LogEntry } from "../types";

export const ACTIONS: Record<string, string> = {
  create: "Thêm", update: "Sửa", delete: "Xóa", import: "Nhập file", seed: "Nạp mẫu", reset: "Đặt lại", backup: "Sao lưu", restore: "Khôi phục", approve: "Duyệt", withdraw: "Bỏ duyệt",
};
export const ENTITIES: Record<string, string> = {
  employee: "Nhân sự", department: "Phòng ban", holiday: "Ngày lễ", rules: "Quy tắc OT", ot: "Duyệt OT", bcc: "Chấm công", data: "Dữ liệu", approval: "OT không chấm công",
};
const CHIP: Record<string, string> = { create: "ok", update: "wait", delete: "bad" };

const nameOf = (names: Record<string, string>, key: string): string => names[key] ?? key;
const optionsOf = (names: Record<string, string>) => (): [string, string][] => Object.entries(names);

/** One entry in full: when, what, and the data before and after the change when it has any. */
function Detail({ entry, onClose }: { entry: LogEntry; onClose: () => void }) {
  const changed = entry.detail ? (JSON.parse(entry.detail) as { before: unknown; after: unknown }) : null;
  const show = (v: unknown) => (v === null ? "—" : JSON.stringify(v, null, 2));
  return (
    <Notice title="Chi tiết nhật ký" wide onClose={onClose}>
      <p>{entry.summary}</p>
      <p className="muted">{timestampText(entry.at)} · {nameOf(ACTIONS, entry.action)} · {nameOf(ENTITIES, entry.entity)}</p>
      {changed && (
        <div className="cols2">
          <div><h4>Trước</h4><pre className="code">{show(changed.before)}</pre></div>
          <div><h4>Sau</h4><pre className="code">{show(changed.after)}</pre></div>
        </div>
      )}
    </Notice>
  );
}

/** "Nhật ký": every import, addition, change and removal, newest first. */
export function Log() {
  const app = useApp();
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [viewing, setViewing] = useState<LogEntry | null>(null);
  const { boot, say } = app;

  useEffect(() => {
    let live = true;
    api.log().then((list) => live && setEntries(list), (e: Error) => live && say(e.message));
    return () => { live = false; };
  }, [boot, say]);

  const cols = useMemo<Col<LogEntry>[]>(() => [
    { label: "#", cls: "num", cell: (_e, n) => String(n) },
    { label: "Thời điểm", sort: (e) => e.at, cell: (e) => timestampText(e.at, false) },
    { label: "Hành động", sort: (e) => nameOf(ACTIONS, e.action), cell: (e) => <span className={`chip ${CHIP[e.action] ?? "neutral"}`}>{nameOf(ACTIONS, e.action)}</span> },
    { label: "Đối tượng", sort: (e) => nameOf(ENTITIES, e.entity), cell: (e) => nameOf(ENTITIES, e.entity) },
    { label: "Nội dung", sort: (e) => e.summary, cell: (e) => e.summary },
  ], []);
  const filters = useMemo<Filter<LogEntry>[]>(() => [
    { label: "Hành động", options: optionsOf(ACTIONS), test: (e, v) => e.action === v },
    { label: "Đối tượng", options: optionsOf(ENTITIES), test: (e, v) => e.entity === v },
    { label: "Ngày", type: "date", get: (e) => localDay(e.at) },
  ], []);

  const exportCsv = () => {
    const head = ["Thời điểm", "Hành động", "Đối tượng", "Nội dung"];
    saveText("nhat-ky.csv", csvOf([head, ...entries.map((e) => [timestampText(e.at), nameOf(ACTIONS, e.action), nameOf(ENTITIES, e.entity), e.summary])]));
  };
  return (
    <>
      <Head title="Nhật ký" sub="Mọi lần nhập file, thêm, sửa, xóa, đặt lại và sao lưu, mới nhất ở trên." />
      <section className="card">
        <Table id="nhat-ky" label="Nhật ký" cols={cols} rows={entries} rowKey={(e) => String(e.id)} text={(e) => `${e.summary} ${e.subject}`} filters={filters} onRowClick={setViewing} toolbar={<button className="btn" type="button" onClick={exportCsv}><Icon name="dl" />Xuất CSV</button>} />
      </section>
      {viewing && <Detail entry={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}
