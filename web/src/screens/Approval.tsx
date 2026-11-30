import { useApp } from "../state/AppState";
import { api } from "../lib/api";
import { hoursText, moneyText } from "../lib/format";
import type { DetailRow } from "../types";

/** What the part without attendance is, in words: "21:00–03:00". */
export const unclockedHours = (r: DetailRow): string => r.unclocked.map((p) => `${p.start}–${p.end}`).join(", ");

/**
 * The box a manager ticks to approve the part of an overtime that has no attendance. Ticking it adds that part to
 * what is paid; unticking takes it out again. Every change is logged by the server and can be undone from the message.
 */
export function ApproveBox({ row }: { row: DetailRow }) {
  const app = useApp();
  const name = `${row.name}, ${row.day}, ${unclockedHours(row)}`;
  const set = async (approved: boolean): Promise<void> => {
    const error = await app.run("Đang lưu…", async () => { await api.approve(row.rowId, approved); await app.reload(); });
    if (error) app.say(error);
    else app.say(approved ? `Đã duyệt OT không chấm công của ${row.name}.` : `Đã bỏ duyệt OT không chấm công của ${row.name}.`, () => void set(!approved));
  };
  return (
    <label className="apbox">
      <input type="checkbox" aria-label={`Duyệt OT không chấm công: ${name}`} checked={row.unclockedPaid} onChange={(e) => void set(e.target.checked)} />
      {row.unclockedPaid ? "Đã duyệt" : "Duyệt"}
    </label>
  );
}

/** The row under a registration that was clocked in part: the part with no attendance, with its box to tick. */
export function UnclockedRow({ row }: { row: DetailRow }) {
  return (
    <div className={`unclocked${row.unclockedPaid ? " paid" : ""}`}>
      <span className="chip wait">Không chấm công</span>
      <span>{unclockedHours(row)} · {hoursText(row.unclockedMinutes)} giờ · {moneyText(row.unclockedMoney)} đ</span>
      <span className="muted">{row.unclockedPaid ? "đã tính vào dòng trên" : row.unclockedStale ? "đã duyệt trước đây nhưng giờ đã đổi, cần duyệt lại" : "chưa tính; chỉ để xem"}</span>
      <span className="grow" />
      <ApproveBox row={row} />
    </div>
  );
}
