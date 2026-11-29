import { useRef } from "react";
import { Icon } from "../icons";
import { maskTime, validTime } from "../lib/timeText";

/**
 * A time typed as hh:mm with a clock to pick from. An hour above 23 or a minute above 59 is marked as wrong at once.
 * Its value is the text of the box; it is a valid time only when validTime says so.
 */
export function TimeField({ value, onChange, label, className }: { value: string; onChange: (text: string) => void; label: string; className?: string }) {
  const picker = useRef<HTMLInputElement>(null);
  const wrong = value !== "" && (value.length === 5 ? !validTime(value) : value.length > 2 && Number(value.slice(0, 2)) > 23);
  return (
    <span className="datefield">
      <input
        className={className} type="text" inputMode="numeric" autoComplete="off" placeholder="hh:mm" aria-label={label}
        aria-invalid={wrong || undefined} value={value} onChange={(e) => onChange(maskTime(e.target.value))}
      />
      <button className="ibtn" type="button" title="Chọn giờ" aria-label={`${label}: chọn giờ`} onClick={() => picker.current?.showPicker?.()}><Icon name="clock" /></button>
      <input ref={picker} className="datepick" type="time" tabIndex={-1} aria-hidden="true" value={validTime(value) ? value : ""} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}
