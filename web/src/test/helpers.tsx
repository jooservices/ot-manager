import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { vi } from "vitest";
import { Toast } from "../components/Dialog";
import { forgetTables } from "../lib/tableLogic";
import { AppProvider, useApp } from "../state/AppState";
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
    "GET /api/update": { body: { current: "test", latest: "test", newer: false, page: "" } },
    "GET /api/state": { body: { empty: false, pristine: false } },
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
  forgetTables();
  return { calls, bodies };
}

/** Shows the screen once the data has arrived (the application does the same) and the toast the way the shell does. */
function ToastHost({ children, gate }: { children: ReactElement; gate: boolean }) {
  const app = useApp();
  return (
    <>
      {app.boot || !gate ? children : null}
      <Toast message={app.toast} undo={app.toastUndo} onClose={app.clearToast} />
    </>
  );
}

/** Renders a screen inside the application state. */
export const renderScreen = (ui: ReactElement, gate = true) =>
  render(
    <AppProvider>
      <ToastHost gate={gate}>{ui}</ToastHost>
    </AppProvider>,
  );

/** The rows of the body of a table, by its accessible name. */
export const bodyRows = (name: string): HTMLElement[] => {
  return [...screen.getByRole("table", { name }).querySelectorAll("tbody tr")] as HTMLElement[];
};

/** Shows every column of a table and sorts by each one, so that every column's value is read. */
export async function exerciseTable(name: string): Promise<void> {
  const table = () => screen.getByRole("table", { name });
  const box = table().closest(".card") as HTMLElement;
  const chooser = within(box).queryByRole("button", { name: /^Cột/ });
  if (chooser) {
    await userEvent.click(chooser);
    await userEvent.click(within(box).getByRole("button", { name: "Tất cả" }));
    await userEvent.click(chooser);
  }
  for (const header of within(table()).getAllByRole("columnheader")) {
    const button = within(header).queryByRole("button");
    if (button) {
      await userEvent.click(button);
      await userEvent.click(button);
      await userEvent.click(button);
    }
  }
  const search = within(box).getByLabelText(`Tìm trong ${name}`);
  await userEvent.type(search, "a");
  await userEvent.clear(search);
  await waitFor(() => expect(table()).toBeInTheDocument());
}
