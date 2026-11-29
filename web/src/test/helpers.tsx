import { render } from "@testing-library/react";
import { ThemeProvider } from "@mui/material";
import type { ReactElement } from "react";
import { vi } from "vitest";
import { Toast } from "../components/Dialogs";
import { AppProvider, useApp } from "../state/AppState";
import { theme } from "../theme";
import { boot, report } from "./fixtures";

export type Handler = (body: unknown, url: string) => { status?: number; body?: unknown };
export type Routes = Record<string, Handler | { status?: number; body?: unknown }>;

/** Replaces fetch with a table of answers keyed by "METHOD /path"; returns the calls made, in order. */
export function stubApi(routes: Routes = {}): { calls: string[]; bodies: unknown[] } {
  const calls: string[] = [];
  const bodies: unknown[] = [];
  const all: Routes = {
    "GET /api/bootstrap": { body: boot() },
    "GET /api/calculation": { body: report() },
    ...routes,
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const key = `${init?.method ?? "GET"} ${url.split("?")[0]}`;
      calls.push(`${init?.method ?? "GET"} ${url}`);
      const parsed = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : init?.body;
      bodies.push(parsed);
      const route = all[key];
      if (route === undefined) return new Response(JSON.stringify({ error: `no route ${key}` }), { status: 500 });
      const answer = typeof route === "function" ? route(parsed, url) : route;
      const status = answer.status ?? (answer.body === undefined ? 204 : 200);
      return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status });
    }),
  );
  return { calls, bodies };
}

/** Shows the toast the way the shell does, so a test can see what the screen said. */
function ToastHost({ children }: { children: ReactElement }) {
  const app = useApp();
  return (
    <>
      {children}
      <Toast message={app.toast} onClose={app.clearToast} />
    </>
  );
}

/** Renders a screen inside the theme and the application state. */
export const renderScreen = (ui: ReactElement) =>
  render(
    <ThemeProvider theme={theme}>
      <AppProvider>
        <ToastHost>{ui}</ToastHost>
      </AppProvider>
    </ThemeProvider>,
  );
