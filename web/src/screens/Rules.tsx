import { useEffect, useState } from "react";
import { ChangeNotice } from "../components/ChangeNotice";
import { DecimalInput } from "../components/DecimalInput";
import { Head } from "../components/Table";
import { Icon } from "../icons";
import { api } from "../lib/api";
import { useApp, useData } from "../state/AppState";
import type { Settings } from "../types";

/** The statutory defaults (Labour Code 2019): caps 4h, 12h, 12h a day, 40h a month, 200h a year. */
export const DEFAULT_RULES: Settings = {
  dayCapHours: { ordinary: 4.75, rest: 12, holiday: 12 },
  monthCapHours: 40,
  yearCapHours: 200,
  standardHours: 200,
  coefficients: { ordinary: [1.5, 2.1, 2, 2], rest: [2, 2.7, 2.7, 2.7], holiday: [3, 3.9, 3.9, 3.9] },
};

export const isDirty = (draft: Settings, saved: Settings): boolean => JSON.stringify(draft) !== JSON.stringify(saved);

/** The first thing wrong with the rules, in words, or "" when they can be saved. */
export function validateRules(d: Settings): string {
  const caps = [d.dayCapHours.ordinary, d.dayCapHours.rest, d.dayCapHours.holiday];
  const numbers = [...caps, d.monthCapHours, d.yearCapHours, d.standardHours, ...d.coefficients.ordinary, ...d.coefficients.rest, ...d.coefficients.holiday];
  if (numbers.some((x) => !Number.isFinite(x) || x <= 0)) return "Mọi giá trị phải là số lớn hơn 0.";
  if (caps.some((x) => x > 24)) return "Mốc OT mỗi ngày không được vượt quá 24 giờ.";
  if (d.yearCapHours < d.monthCapHours) return "Mốc năm phải lớn hơn hoặc bằng mốc tháng.";
  if (d.standardHours > 744) return "Số giờ chuẩn mỗi tháng phải từ 1 đến 744 giờ (31 ngày × 24 giờ).";
  if ([...d.coefficients.ordinary, ...d.coefficients.rest, ...d.coefficients.holiday].some((c) => c < 1 || c > 10)) return "Hệ số OT phải từ 1 đến 10.";
  if (d.monthCapHours < Math.max(...caps)) return "Mốc OT mỗi tháng không được nhỏ hơn mốc mỗi ngày.";
  if (d.monthCapHours > d.standardHours * 1.5) return "Mốc OT mỗi tháng không được vượt quá 1,5 lần số giờ chuẩn.";
  if (d.yearCapHours > d.monthCapHours * 12) return "Mốc OT mỗi năm không được vượt quá 12 lần mốc mỗi tháng.";
  return "";
}

type DayKey = keyof Settings["dayCapHours"];
const KINDS: [DayKey, string][] = [["ordinary", "Ngày thường"], ["rest", "Ngày nghỉ (theo phòng)"], ["holiday", "Ngày lễ"]];
const shown = (n: number): number | string => (Number.isNaN(n) ? "" : n);
const read = (text: string): number => (text === "" ? NaN : Number(text));

function Field({ label, value, step, min, hint, onChange }: { label: string; value: number; step: number; min: number; hint?: string; onChange: (n: number) => void }) {
  return (
    <label className="fld">
      {label}
      <input type="number" step={step} min={min} value={shown(value)} onChange={(e) => onChange(read(e.target.value))} />
      {hint && <small>{hint}</small>}
    </label>
  );
}

/** "Quy tắc OT": the caps and coefficients every calculation uses. */
export function Rules({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const app = useApp();
  const saved = useData().rules;
  const [draft, setDraft] = useState<Settings>(saved);
  const [error, setError] = useState("");
  const dirty = isDirty(draft, saved);
  const live = dirty ? validateRules(draft) : ""; // what is wrong is said while the person types, not only on Lưu
  useEffect(() => setDraft(saved), [saved]); // what is saved changed (after saving, or the data arrived): show it
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  const edit = (change: (d: Settings) => Settings) => {
    setDraft(change);
    setError("");
  };
  const setCap = (k: DayKey, n: number) => edit((d) => ({ ...d, dayCapHours: { ...d.dayCapHours, [k]: n } }));
  const setCoef = (k: DayKey, i: number, n: number) => edit((d) => ({ ...d, coefficients: { ...d.coefficients, [k]: d.coefficients[k].map((c, j) => (j === i ? n : c)) as Settings["coefficients"][DayKey] } }));
  const save = async () => {
    const problem = validateRules(draft);
    if (problem) return setError(problem);
    const message = await app.run("Đang lưu…", async () => { await api.saveRules(draft); await app.reload(); });
    if (message) return setError(message);
    app.setNotice("quy-tac-ot", "Đã lưu quy tắc OT.");
    app.say("Đã lưu quy tắc OT.");
  };

  return (
    <>
      <Head title="Quy tắc OT" sub="Mốc giờ OT tối đa, hệ số OT và số giờ chuẩn dùng để tính tiền OT." />
      <ChangeNotice view="quy-tac-ot" />
      <section className="card">
        <h3 className="ctitle">Giờ OT tối đa</h3>
        <div className="fgrid">
          <Field label="Mỗi ngày, ngày thường (giờ)" value={draft.dayCapHours.ordinary} step={0.25} min={0.5} hint="Mặc định 4,75; phòng nào có giới hạn riêng (ví dụ Bảo trì 4) đặt ở Phòng ban" onChange={(n) => setCap("ordinary", n)} />
          <Field label="Mỗi ngày, ngày nghỉ (giờ)" value={draft.dayCapHours.rest} step={0.5} min={0.5} hint="Mặc định 12" onChange={(n) => setCap("rest", n)} />
          <Field label="Mỗi ngày, ngày lễ (giờ)" value={draft.dayCapHours.holiday} step={0.5} min={0.5} hint="Mặc định 12" onChange={(n) => setCap("holiday", n)} />
          <Field label="Mỗi tháng (giờ)" value={draft.monthCapHours} step={1} min={1} hint="Mặc định 40" onChange={(n) => edit((d) => ({ ...d, monthCapHours: n }))} />
          <Field label="Mỗi năm (giờ)" value={draft.yearCapHours} step={1} min={1} hint="Mặc định 200. Một số ngành được tới 300 giờ nhưng phải thông báo cho cơ quan quản lý lao động." onChange={(n) => edit((d) => ({ ...d, yearCapHours: n }))} />
        </div>
        <p className="cnote">Giờ OT vượt mốc ngày, tháng hoặc năm tại thời điểm đó thì chịu thuế ngay. Năm tính từ 01/01 đến 31/12.</p>
      </section>
      <section className="card">
        <h3 className="ctitle">Hệ số OT</h3>
        <div className="tablewrap">
          <table aria-label="Hệ số OT">
            <thead>
              <tr>
                {["Loại ngày", "6h–22h", "22h–24h, đã có OT ban ngày", "22h–24h, chưa có OT ban ngày", "0h–6h"].map((h) => <th key={h}><span className="plain">{h}</span></th>)}
              </tr>
            </thead>
            <tbody>
              {KINDS.map(([k, label]) => (
                <tr key={k}>
                  <td>{label}</td>
                  {[0, 1, 2, 3].map((i) => (
                    <td key={i}>
                      <DecimalInput className="cellin sm" label={`${label}, cột ${i + 1}`} value={draft.coefficients[k][i] as number} onChange={(n) => setCoef(k, i, n)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="cnote">“Đã có OT ban ngày” nghĩa là cùng ngày lịch đó đã có OT trong khung 6h–22h. Hết 0h là sang ngày mới.</p>
      </section>
      <section className="card">
        <h3 className="ctitle">Lương giờ</h3>
        <div className="fgrid">
          <Field label="Số giờ chuẩn mỗi tháng" value={draft.standardHours} step={1} min={1} onChange={(n) => edit((d) => ({ ...d, standardHours: n }))} />
        </div>
        <p className="cnote">Lương giờ = lương tháng ÷ số giờ chuẩn. Từng nhân sự vẫn sửa tay được.</p>
      </section>
      {(error || live) && <p className="err" role="alert">{error || live}</p>}
      <div className="actions">
        <button className="btn" type="button" onClick={() => { setDraft(DEFAULT_RULES); setError(""); app.say("Đã đưa về giá trị mặc định. Bấm Lưu để áp dụng."); }}><Icon name="refresh" />Khôi phục mặc định</button>
        <button className="btn" type="button" disabled={!dirty} onClick={() => { setDraft(saved); setError(""); }}><Icon name="undo" />Hủy thay đổi</button>
        <button className="btn primary" type="button" disabled={!dirty} onClick={() => void save()}><Icon name="save" />Lưu</button>
      </div>
    </>
  );
}
