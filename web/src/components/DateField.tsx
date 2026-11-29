import { useEffect, useRef, useState } from "react";
import { Icon } from "../icons";
import { isoToVn, vnToIso } from "../lib/format";

/** The ISO day of a text typed as dd/mm/yyyy; "" when it is not a real date. */
const realIso = (text: string): string => {
  const iso = vnToIso(text);
  const day = new Date(`${iso}T00:00:00Z`);
  return iso !== "" && !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === iso ? iso : "";
};

/** Groups typed digits as dd/mm/yyyy. */
const mask = (raw: string): string => {
  const d = raw.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
};

/**
 * A date typed as dd/mm/yyyy, whatever the language of the browser, with a calendar to pick from.
 * Its value is the ISO day ("2026-07-01"), or "" while the text is not a complete date.
 */
export function DateField({ value, onChange, label, name, className }: { value: string; onChange: (iso: string) => void; label: string; name?: string; className?: string }) {
  const [text, setText] = useState(value ? isoToVn(value) : "");
  const picker = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setText((current) => (realIso(current) === value ? current : value ? isoToVn(value) : ""));
  }, [value]);
  const type = (raw: string) => {
    const next = mask(raw);
    setText(next);
    onChange(realIso(next));
  };
  return (
    <span className="datefield">
      <input name={name} className={className} type="text" inputMode="numeric" autoComplete="off" placeholder="dd/mm/yyyy" aria-label={label} value={text} onChange={(e) => type(e.target.value)} />
      <button className="ibtn" type="button" title="Chọn từ lịch" aria-label={`${label}: chọn từ lịch`} onClick={() => picker.current?.showPicker?.()}><Icon name="calendar" /></button>
      <input ref={picker} className="datepick" type="date" tabIndex={-1} aria-hidden="true" value={value} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}
