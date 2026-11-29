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
  setMonth: (month: number) => void;
  /** Reloads the data and the calculation after something changed. */
  reload: () => Promise<void>;
  /** Runs an action behind the waiting layer; an error comes back as its message. */
  run: (text: string, action: () => Promise<void>) => Promise<string>;
  say: (message: string) => void;
  clearToast: () => void;
}

const Context = createContext<AppState | null>(null);

export function useApp(): AppState {
  const state = useContext(Context);
  if (!state) throw new Error("useApp needs an AppProvider");
  return state;
}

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
    () => ({ boot, report, month, loadError, busy, toast, setMonth: setChosen, reload, run, say: setToast, clearToast: () => setToast("") }),
    [boot, report, month, loadError, busy, toast, reload, run],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
