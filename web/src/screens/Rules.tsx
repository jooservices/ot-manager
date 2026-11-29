import { useEffect, useState } from "react";
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from "@mui/material";
import { Page } from "../components/Page";
import { api } from "../lib/api";
import { useApp } from "../state/AppState";
import type { Coefficients, DayTypes, Settings } from "../types";

/** The statutory defaults (Labour Code 2019): caps 4h, 12h, 12h a day, 40h a month, 200h a year. */
export const DEFAULT_RULES: Settings = {
  dayCapHours: { ordinary: 4, rest: 12, holiday: 12 },
  monthCapHours: 40,
  yearCapHours: 200,
  standardHours: 200,
  coefficients: { ordinary: [1.5, 2.1, 2, 2], rest: [2, 2.7, 2.7, 2.7], holiday: [3, 3.9, 3.9, 3.9] },
};

export const isDirty = (draft: Settings, saved: Settings): boolean => JSON.stringify(draft) !== JSON.stringify(saved);

const DAY_KINDS: { key: keyof DayTypes<number>; label: string }[] = [
  { key: "ordinary", label: "Ngày thường" },
  { key: "rest", label: "Ngày nghỉ" },
  { key: "holiday", label: "Ngày lễ" },
];
const COEF_LABELS = ["6h–22h", "22h–24h, đã có OT ngày", "22h–24h, chưa có OT ngày", "0h–6h"];

const parse = (text: string): number => Number(text.replace(",", "."));

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value).replace(".", ","));
  // Follow the value when it changed from outside (undo, defaults), but never overwrite what is being typed.
  useEffect(() => setText((t) => (parse(t) === value ? t : String(value).replace(".", ","))), [value]);
  return (
    <TextField
      label={label} value={text} sx={{ width: 180 }}
      onChange={(e) => { setText(e.target.value); const n = parse(e.target.value); if (Number.isFinite(n)) onChange(n); }}
      slotProps={{ htmlInput: { inputMode: "decimal" } }}
    />
  );
}

/** "Quy tắc OT": the caps and coefficients every calculation uses. */
export function Rules({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const app = useApp();
  const saved = app.boot?.rules ?? DEFAULT_RULES;
  const [draft, setDraft] = useState<Settings>(saved);
  const [error, setError] = useState("");
  const dirty = isDirty(draft, saved);
  useEffect(() => setDraft(saved), [saved]); // what is saved changed (after saving, or the data arrived): show it
  useEffect(() => {
    onDirty(dirty);
    return () => onDirty(false);
  }, [dirty, onDirty]);

  const setCap = (key: keyof DayTypes<number>, n: number) => setDraft((d) => ({ ...d, dayCapHours: { ...d.dayCapHours, [key]: n } }));
  const setCoef = (key: keyof DayTypes<Coefficients>, i: number, n: number) =>
    setDraft((d) => ({ ...d, coefficients: { ...d.coefficients, [key]: d.coefficients[key].map((c, k) => (k === i ? n : c)) as Coefficients } }));
  const save = async () => {
    setError("");
    const message = await app.run("Đang lưu…", async () => { await api.saveRules(draft); await app.reload(); });
    if (message) setError(message);
    else app.say("Đã lưu quy tắc OT. Các con số tính lại theo quy tắc mới.");
  };

  return (
    <Page title="Quy tắc OT" sub="Mốc giờ và hệ số dùng để tính. Mặc định theo Bộ luật Lao động 2019; sửa khi công ty có quy định khác.">
      <Paper variant="outlined" sx={{ p: 4 }}>
        <Typography variant="h2" sx={{ mb: 4 }}>Mốc giờ OT</Typography>
        <Stack direction="row" sx={{ gap: 4, flexWrap: "wrap" }}>
          {DAY_KINDS.map((k) => (<NumberField key={k.key} label={`Mốc OT ${k.label.toLowerCase()} (giờ)`} value={draft.dayCapHours[k.key]} onChange={(n) => setCap(k.key, n)} />))}
          <NumberField label="Mốc OT tháng (giờ)" value={draft.monthCapHours} onChange={(n) => setDraft((d) => ({ ...d, monthCapHours: n }))} />
          <NumberField label="Mốc OT năm (giờ)" value={draft.yearCapHours} onChange={(n) => setDraft((d) => ({ ...d, yearCapHours: n }))} />
          <NumberField label="Giờ chuẩn mỗi tháng" value={draft.standardHours} onChange={(n) => setDraft((d) => ({ ...d, standardHours: n }))} />
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 3 }}>Giờ vượt mốc ngày, tháng hoặc năm là giờ chịu thuế. Lương giờ = lương tháng ÷ giờ chuẩn mỗi tháng.</Typography>
      </Paper>
      <Paper variant="outlined" sx={{ p: 4 }}>
        <Typography variant="h2" sx={{ mb: 4 }}>Hệ số</Typography>
        {DAY_KINDS.map((k) => (
          <Box key={k.key} sx={{ mb: 4 }}>
            <Typography variant="h3" sx={{ mb: 2 }}>{k.label}</Typography>
            <Stack direction="row" sx={{ gap: 4, flexWrap: "wrap" }}>
              {COEF_LABELS.map((label, i) => (<NumberField key={label} label={label} value={draft.coefficients[k.key][i] as number} onChange={(n) => setCoef(k.key, i, n)} />))}
            </Stack>
          </Box>
        ))}
      </Paper>
      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" sx={{ gap: 3 }}>
        <Button variant="contained" onClick={() => void save()} disabled={!dirty}>Lưu</Button>
        <Button onClick={() => { setDraft(saved); setError(""); }} disabled={!dirty}>Hoàn tác thay đổi</Button>
        <Button onClick={() => { setDraft(DEFAULT_RULES); setError(""); }}>Đặt về mặc định</Button>
      </Stack>
    </Page>
  );
}
