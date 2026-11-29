import { moneyText, moneyValue } from "../lib/format";

/** A box for an amount of money: it groups the digits as they are typed (12.000.000) and keeps only the digits. */
export function MoneyInput({ value, onChange, name }: { value: string; onChange: (digits: string) => void; name?: string }) {
  const digits = value.replace(/\D/g, "");
  return (
    <input
      name={name} type="text" inputMode="numeric" autoComplete="off" value={digits === "" ? "" : moneyText(moneyValue(digits))}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
    />
  );
}
