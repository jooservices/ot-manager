import { isoToVn, vnToIso } from "../lib/format";
import { DateField } from "./DateField";
import { TimeField } from "./TimeField";

/** Splits "dd/mm/yyyy hh:mm" into its date and its time; either may be missing. */
const split = (text: string): [string, string] => {
  const [day = "", time = ""] = text.split(" ");
  return [day, time];
};

/** A date and a time in one value, "dd/mm/yyyy hh:mm", each with its own picker. */
export function DateTimeField({ value, onChange, label }: { value: string; onChange: (text: string) => void; label: string }) {
  const [day, time] = split(value);
  const join = (d: string, t: string) => (d || t ? `${d} ${t}`.trimEnd() : "");
  return (
    <span className="datetimefield">
      <DateField label={`${label}: ngày`} value={vnToIso(day)} onChange={(iso) => onChange(join(iso ? isoToVn(iso) : "", time))} />
      <TimeField label={`${label}: giờ`} value={time} onChange={(t) => onChange(join(day, t))} />
    </span>
  );
}
