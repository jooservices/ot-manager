import type { Cell, FileData, LogEntry, Bootstrap, DataState, SeedPart, Department, DepartmentView, Employee, FileKind, Holiday, ImportResult, Report, Settings, UpdateInfo, QuizQuestion } from "../types";

/** An error the server explained in words for the user. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

const FALLBACK = "Không kết nối được với ứng dụng. Kiểm tra rằng OT Manager vẫn đang chạy.";

async function failure(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return new ApiError(body.error ?? FALLBACK, response.status);
}

async function send(method: string, path: string, body?: BodyInit, type?: string): Promise<Response> {
  const response = await fetch(path, { method, body, headers: type ? { "Content-Type": type } : undefined }).catch(() => {
    throw new ApiError(FALLBACK, 0);
  });
  if (!response.ok) throw await failure(response);
  return response;
}

async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await send(method, path, body === undefined ? undefined : JSON.stringify(body), body === undefined ? undefined : "application/json");
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export interface DepartmentInput {
  name: string;
  key: string;
  satOff: boolean;
  sunOff: boolean;
  ordinaryCap: number;
}
export interface EmployeeInput {
  name: string;
  deptId: number;
  salary: number;
  hourly: number;
}

export const api = {
  bootstrap: () => json<Bootstrap>("GET", "/api/bootstrap"),
  suggestKey: (name: string) => json<{ key: string }>("GET", `/api/departments/suggest-key?name=${encodeURIComponent(name)}`).then((r) => r.key),
  createDepartment: (input: DepartmentInput) => json<Department>("POST", "/api/departments", input),
  updateDepartment: (id: number, input: DepartmentInput) => json<DepartmentView>("PUT", `/api/departments/${id}`, input),
  deleteDepartment: (id: number) => json<void>("DELETE", `/api/departments/${id}`),
  createEmployee: (input: EmployeeInput) => json<Employee>("POST", "/api/employees", input),
  updateEmployee: (id: number, input: EmployeeInput) => json<Employee>("PUT", `/api/employees/${id}`, input),
  deleteEmployee: (id: number) => json<void>("DELETE", `/api/employees/${id}`),
  saveHoliday: (day: string, name: string) => json<Holiday>("POST", "/api/holidays", { day, name }),
  saveHolidayRange: (from: string, to: string, name: string) => json<{ count: number }>("POST", "/api/holidays/range", { from, to, name }),
  deleteHoliday: (day: string) => json<void>("DELETE", `/api/holidays/${day}`),
  saveRules: (rules: Settings) => json<Settings>("PUT", "/api/rules", rules),
  importFile: (kind: FileKind, name: string, rows: unknown[][], hash: string) => json<ImportResult>("POST", `/api/files/${kind}`, { name, hash, rows }),
  clearFile: (kind: FileKind) => json<void>("DELETE", `/api/files/${kind}`),
  fileRows: (kind: FileKind, month: number) => json<FileData>("GET", `/api/data/${kind}?month=${month}`),
  deleteBatch: (kind: FileKind, id: number) => json<{ deleted: number }>("DELETE", `/api/data/${kind}/batches/${id}`).then((r) => r.deleted),
  backups: () => json<{ dir: string; files: { name: string; size: number; at: string }[] }>("GET", "/api/backups"),
  undelete: (kind: FileKind) => json<{ restored: number }>("POST", `/api/data/${kind}/undelete`).then((r) => r.restored),
  createPeople: (items: { name: string; deptId: number }[]) => json<{ created: number; skipped: { name: string; reason: string }[] }>("POST", "/api/employees/bulk", { items }),
  deleteRows: (kind: FileKind, ids: number[]) => json<{ deleted: number }>("DELETE", `/api/data/${kind}/rows`, { ids }).then((r) => r.deleted),
  undoImport: (kind: FileKind) => json<{ deleted: number }>("POST", `/api/data/${kind}/undo`).then((r) => r.deleted),
  editRow: (kind: FileKind, id: number, cells: Cell[]) => json<void>("PUT", `/api/data/${kind}/${id}`, { cells }),
  resolveRow: (kind: FileKind, id: number, useFile: boolean) => json<void>("POST", `/api/data/${kind}/${id}/resolve`, { useFile }),
  calculation: (month: number) => json<Report>("GET", `/api/calculation?month=${month}`),
  seed: (part: SeedPart) => json<void>("POST", `/api/seed/${part}`),
  reset: () => json<void>("POST", "/api/reset"),
  log: () => json<{ entries: LogEntry[] }>("GET", "/api/log").then((r) => r.entries),
  state: () => json<DataState>("GET", "/api/state"),
  restore: (data: ArrayBuffer) => send("POST", "/api/restore", data, "application/octet-stream").then(() => undefined),
  shutdown: () => json<void>("POST", "/api/shutdown"),
  /** A question to ask, other than the one with id `not`; null when none is kept. */
  quiz: (not: number) => json<QuizQuestion | undefined>("GET", `/api/quiz?not=${not}`).then((q) => q ?? null),
  answer: (id: number, choice: string) => json<{ correct: boolean }>("POST", "/api/quiz", { id, choice }),
  setQuiz: (enabled: boolean) => json<void>("PUT", "/api/quiz/enabled", { enabled }),
  approve: (rowId: number, approved: boolean) => json<void>("POST", "/api/approvals", { rowId, approved }),
  checkUpdate: () => json<UpdateInfo>("GET", "/api/update"),
  installUpdate: () => json<UpdateInfo>("POST", "/api/update"),
  health: () => json<{ status: string; version: string }>("GET", "/api/health"),
  /** The address of the Excel export of a month; with `employees` only those people (what the person filtered to). */
  exportUrl: (month: number, employees?: number[]) => `/api/export?month=${month}${employees ? `&emp=${employees.join(",")}` : ""}`,
  backupUrl: "/api/backup",
};
