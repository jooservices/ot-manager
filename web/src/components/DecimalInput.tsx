import { useEffect, useState } from "react";

const show = (n: number): string => (Number.isNaN(n) ? "" : String(n).replace(".", ","));
const parse = (text: string): number => (text.trim() === "" ? NaN : Number(text.trim().replace(",", ".")));

/** A number typed with a decimal comma, as Vietnamese write it; an empty or invalid text is NaN. */
export function DecimalInput({ value, onChange, label, className }: { value: number; onChange: (n: number) => void; label: string; className?: string }) {
  const [text, setText] = useState(show(value));
  useEffect(() => {
    setText((current) => (Object.is(parse(current), value) ? current : show(value)));
  }, [value]);
  return (
    <input
      className={className} type="text" inputMode="decimal" aria-label={label} value={text}
      onChange={(e) => { setText(e.target.value); onChange(parse(e.target.value)); }}
    />
  );
}
