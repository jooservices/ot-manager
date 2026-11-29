import { useState } from "react";
import { useApp } from "./AppState";

export interface DeletionOptions<R> {
  /** What the rows are called in the messages: "nhân sự", "phòng". */
  noun: string;
  nameOf: (row: R) => string;
  /** Deletes one row; a rejection counts as "could not be deleted". */
  remove: (row: R) => Promise<unknown>;
  /** Rows that cannot be deleted are skipped without asking the server. */
  deletable?: (row: R) => boolean;
}

/** The state and the steps of deleting one row or a selection of rows: choose, ask, delete, say what happened. */
export function useDeletion<R>({ noun, nameOf, remove, deletable = () => true }: DeletionOptions<R>) {
  const app = useApp();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<R[] | null>(null);

  const confirm = async () => {
    const list = pending ?? [];
    setPending(null);
    let done = 0;
    let reason = "";
    await app.run("Đang xóa…", async () => {
      for (const row of list) {
        if (!deletable(row)) continue;
        const failure = await remove(row).then(() => null, (e: Error) => e.message);
        if (failure === null) done++;
        else reason ||= failure;
      }
      await app.reload();
    });
    setSelected(new Set());
    const failed = list.length - done;
    if (failed && done === 0 && reason) app.say(reason);
    else if (failed) app.say(`Đã xóa ${done} ${noun}, ${failed} không xóa được.`);
    else app.say(list.length === 1 ? `Đã xóa ${nameOf(list[0] as R)}.` : `Đã xóa ${list.length} ${noun}.`);
  };
  return { selected, setSelected, pending, ask: setPending, cancel: () => setPending(null), confirm };
}
