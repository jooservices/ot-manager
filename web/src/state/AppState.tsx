import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type { Bootstrap, Report } from "../types";

export interface AppState {
  boot: Bootstrap | null;
  report: Report | null;
  month: number;
  loadError: string;
  busy: string;
  toast: string;
  /** What the "Hoàn tác" button of the toast does, when the message offers to undo something. */
  toastUndo: (() => void) | null;
  /** A remark shown at the top of a settings screen after a change that affects the calculation. */
  notice: { view: string; text: string } | null;
  setMonth: (month: number) => void;
  /** Reloads the data and the calculation after something changed. */
  reload: () => Promise<void>;
  /** Runs an action behind the waiting layer; an error comes back as its message. */
  run: (text: string, action: () => Promise<void>) => Promise<string>;
  say: (message: string, undo?: () => void) => void;
  clearToast: () => void;
  setNotice: (view: string, text: string) => void;
}

const Context = createContext<AppState | null>(null);

export function useApp(): AppState {
  const state = useContext(Context);
  if (!state) throw new Error("useApp needs an AppProvider");
  return state;
}

/** The loaded data. Only the screens use it, and the application shows a screen only once the data has arrived. */
export const useData = (): Bootstrap => useApp().boot as Bootstrap;

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** The month shown: the chosen one when the data has it, else the latest. */
export const effectiveMonth = (chosen: number, months: number[]): number => (months.includes(chosen) ? chosen : (months[months.length - 1] ?? 0));

export function AppProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [chosen, setChosen] = useState(0);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [toastUndo, setToastUndo] = useState<(() => void) | null>(null);
  const say = useCallback((message: string, undo?: () => void) => {
    setToast(message);
    setToastUndo(undo ? () => undo : null);
  }, []);
  const clearToast = useCallback(() => say(""), [say]);
  const [notice, setNoticeState] = useState<{ view: string; text: string } | null>(null);
  const [version, setVersion] = useState(0);
  const month = boot ? effectiveMonth(chosen, boot.months) : 0;

  useEffect(() => {
    let live = true;
    api
      .bootstrap()
      .then((b) => (live ? (setBoot(b), setLoadError("")) : undefined))
      .catch((e: unknown) => (live ? setLoadError(messageOf(e)) : undefined));
    return () => {
      live = false;
    };
  }, [version]);

  useEffect(() => {
    if (!boot) return;
    let live = true;
    api
      .calculation(month)
      .then((r) => (live ? setReport(r) : undefined))
      .catch((e: unknown) => (live ? setLoadError(messageOf(e)) : undefined));
    return () => {
      live = false;
    };
  }, [boot, month]);

  const reload = useCallback(async () => setVersion((v) => v + 1), []);
  const run = useCallback(async (text: string, action: () => Promise<void>) => {
    setBusy(text);
    try {
      await action();
      return "";
    } catch (e) {
      return messageOf(e);
    } finally {
      setBusy("");
    }
  }, []);
  const value = useMemo<AppState>(
    () => ({
      boot, report, month, loadError, busy, toast, toastUndo, notice, setMonth: setChosen, reload, run, say, clearToast,
      setNotice: (view: string, text: string) => setNoticeState({ view, text }),
    }),
    [boot, report, month, loadError, busy, toast, toastUndo, notice, reload, run, say, clearToast],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
