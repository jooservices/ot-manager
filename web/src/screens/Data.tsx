import { useCallback, useEffect, useRef, useState } from "react";
import { Confirm } from "../components/Dialog";
import { Head } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { timestampText } from "../lib/format";
import { useApp, useData } from "../state/AppState";
import type { DataState, SeedPart } from "../types";

const SEEDS: { part: SeedPart; title: string; text: string }[] = [
  { part: "ot", title: "Duyệt OT", text: "460 đăng ký OT đã duyệt, tháng 7 đến tháng 11 năm 2026. Thay file Duyệt OT hiện có." },
  { part: "bcc", title: "Chấm công", text: "6.885 lượt chấm công cùng kỳ. Thay file Chấm công hiện có." },
  { part: "employees", title: "Nhân sự", text: "45 nhân sự có lương. Cần có phòng ban mẫu trước; người đã có mã trùng thì giữ nguyên." },
  { part: "departments", title: "Phòng ban", text: "9 phòng ban với key và ngày nghỉ. Phòng đã có cùng key hoặc tên thì giữ nguyên." },
];

/** "Dữ liệu": add sample data piece by piece, put everything back to the start, back up and restore, quit. */
export function Data() {
  const app = useApp();
  const [state, setState] = useState<DataState | null>(null);
  const [asking, setAsking] = useState(false);
  const [quit, setQuit] = useState<"ask" | "done" | null>(null);
  const restore = useRef<HTMLInputElement>(null);
  const { boot } = app;
  const quiz = useData().quiz;

  const [auto, setAuto] = useState<{ dir: string; files: { name: string; size: number; at: string }[] } | null>(null);
  useEffect(() => { void api.backups().then(setAuto).catch(() => undefined); }, [boot]);

  const refresh = useCallback(() => { void api.state().then(setState).catch(() => undefined); }, []);
  useEffect(refresh, [refresh, boot]);

  const seed = async (part: SeedPart, title: string) => {
    const error = await app.run(`Đang nạp ${title} mẫu…`, async () => { await api.seed(part); await app.reload(); });
    app.say(error || `Đã nạp ${title} mẫu.`);
  };
  const reset = async () => {
    setAsking(false);
    const error = await app.run("Đang đặt lại dữ liệu…", async () => { await api.reset(); await app.reload(); });
    app.say(error || "Đã đặt lại dữ liệu về ban đầu.");
  };
  const askReset = async () => {
    const now = await api.state().catch(() => state);
    if (now?.pristine) await reset();
    else setAsking(true);
  };
  const onRestore = async (file: File | undefined) => {
    if (!file) return;
    const error = await app.run("Đang khôi phục dữ liệu…", async () => { await api.restore(await file.arrayBuffer()); await app.reload(); });
    app.say(error || "Đã khôi phục dữ liệu từ file sao lưu.");
  };
  const setQuiz = async (on: boolean) => {
    const error = await app.run("Đang lưu…", async () => { await api.setQuiz(on); await app.reload(); });
    if (error) app.say(error);
  };
  const stop = async () => {
    await api.shutdown().catch(() => undefined);
    setQuit("done");
  };

  return (
    <>
      <Head title="Dữ liệu" sub="Nạp dữ liệu mẫu để dùng thử ngay, đặt lại về ban đầu, sao lưu và khôi phục." />
      <details className="card advanced">
        <summary className="ctitle">Nâng cao: dữ liệu mẫu</summary>
        {SEEDS.map((s) => (
          <div className="setrow" key={s.part}>
            <div className="setinfo"><b>{s.title}</b><span>{s.text}</span></div>
            <button className="btn" type="button" onClick={() => void seed(s.part, s.title)}><Icon name="data" />Nạp {s.title} mẫu</button>
          </div>
        ))}
        <p className="cnote">Toàn bộ dữ liệu mẫu là dữ liệu giả, dùng để thử các màn hình.</p>
      </details>
      <section className="card">
        <h3 className="ctitle">Đặt lại</h3>
        <div className="setrow">
          <div className="setinfo">
            <b>Đặt lại dữ liệu về ban đầu</b>
            <span>Xóa nhân sự, phòng ban, hai file Excel, quy tắc đã lưu và trả ngày lễ về mặc định.{state && !state.empty && !state.pristine ? " Bạn đã có thay đổi, nên sẽ được hỏi lại trước khi xóa." : ""}</span>
          </div>
          <button className="btn danger" type="button" disabled={state?.empty ?? true} onClick={() => void askReset()}><Icon name="refresh" />Đặt lại dữ liệu</button>
        </div>
      </section>
      <label className="faintset">
        <input type="checkbox" checked={quiz} onChange={(e) => void setQuiz(e.target.checked)} />
        hỏi vui mỗi 15 phút
      </label>
      <section className="card">
        <h3 className="ctitle">Sao lưu</h3>
        <div className="setrow">
          <div className="setinfo"><b>Sao lưu và khôi phục</b><span>Một file duy nhất chứa toàn bộ dữ liệu; dùng để chuyển sang máy khác.</span></div>
          <a className="btn" href={api.backupUrl} download><Icon name="dl" />Sao lưu dữ liệu</a>
          <button className="btn" type="button" onClick={() => restore.current?.click()}><Icon name="upload" />Khôi phục từ file sao lưu</button>
          <input ref={restore} type="file" accept=".db" hidden aria-label="Chọn file sao lưu" onChange={(e) => { void onRestore(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
      </section>
      <section className="card">
        <h3 className="ctitle">Sao lưu tự động</h3>
        <div className="setrow">
          <div className="setinfo">
            <b>Mỗi lần thoát ứng dụng</b>
            <span>Một bản sao lưu được lưu tự động, giữ 10 bản gần nhất{auto ? <> trong thư mục <code>{auto.dir}</code></> : ""}. Muốn quay lại một bản, chọn "Khôi phục từ file sao lưu" rồi chọn file đó.</span>
          </div>
        </div>
        {auto && auto.files.length > 0 && (
          <ul className="backups">
            {auto.files.map((f) => <li key={f.name}>{timestampText(f.at, false)} · <code>{f.name}</code> · {Math.max(1, Math.round(f.size / 1024))} KB</li>)}
          </ul>
        )}
      </section>
      <section className="card">
        <h3 className="ctitle">Ứng dụng</h3>
        <div className="setrow">
          <div className="setinfo"><b>Thoát ứng dụng</b><span>Dừng OT Manager. Dữ liệu đã lưu được giữ nguyên.</span></div>
          <button className="btn" type="button" onClick={() => setQuit("ask")}><Icon name="power" />Thoát ứng dụng</button>
        </div>
      </section>
      {asking && <Confirm title="Đặt lại dữ liệu" label="Đặt lại" icon="refresh" onClose={() => setAsking(false)} onYes={() => void reset()}>Bạn đã có thay đổi so với dữ liệu mẫu hoặc dữ liệu ban đầu. Đặt lại sẽ xóa tất cả. Thao tác này không hoàn tác.</Confirm>}
      {quit === "ask" && <Confirm title="Thoát ứng dụng" label="Thoát" icon="power" onClose={() => setQuit(null)} onYes={() => void stop()}>Ứng dụng sẽ dừng. Chạy lại file OT Manager để dùng tiếp.</Confirm>}
      {quit === "done" && <div className="overlay"><div className="dialog" role="dialog" aria-labelledby="dlgT"><h3 id="dlgT">Đã thoát</h3><p>OT Manager đã dừng. Có thể đóng tab này.</p></div></div>}
    </>
  );
}
