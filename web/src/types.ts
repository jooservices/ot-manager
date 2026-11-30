// Shapes of the JSON the Go API sends and receives.

export interface Department {
  id: number;
  key: string;
  name: string;
  satOff: boolean;
  sunOff: boolean;
  seq: number;
  /** The daily cap on overtime of an ordinary day in minutes for this department; 0 uses the company rule. */
  ordinaryCap: number;
}
export interface DepartmentView extends Department {
  people: number;
}
export interface Employee {
  id: number;
  code: string;
  name: string;
  deptId: number;
  salary: number;
  hourly: number;
  oldCodes: string[];
}
export interface Holiday {
  day: string;
  name: string;
  src: string;
}
export type Coefficients = [number, number, number, number];
export interface DayTypes<T> {
  ordinary: T;
  rest: T;
  holiday: T;
}
export interface Settings {
  dayCapHours: DayTypes<number>;
  monthCapHours: number;
  yearCapHours: number;
  standardHours: number;
  coefficients: DayTypes<Coefficients>;
}
export interface FileState {
  loaded: boolean;
  name: string;
  rows: number;
  /** The months the rows are of. */
  months: number[];
}
export type FileKind = "ot" | "bcc";
export interface Bootstrap {
  departments: DepartmentView[];
  employees: Employee[];
  holidays: Holiday[];
  rules: Settings;
  files: Record<FileKind, FileState>;
  months: number[];
  columns: Record<FileKind, string[]>;
  version: string;
  /** Whether questions are asked now and then; switched off from the "Dữ liệu" screen. */
  quiz: boolean;
}

export type Cell = string | number | null;
export type Row = Cell[];

export interface ImportResult {
  stored: boolean;
  errors: string[];
  warnings: string[];
  count: number;
  groups: string[];
  created: string[];
  added: number;
  existing: number;
  conflicts: number;
  /** Rows of the file that hold no record: empty rows and the headings of the groups. */
  blank: number;
  /** The earlier import this file is identical to, when it is one: nothing was read. */
  sameAs: string;
  sameAt: string;
}

/** A stored row for which a later import offered other content, and where it is among the rows shown. */
export interface RowConflict {
  index: number;
  id: number;
  offered: Row;
}
/** One import that still has rows. */
export interface ImportBatch {
  id: number;
  name: string;
  at: string;
  rows: number;
}
export interface FileData {
  rows: Row[];
  /** The stored row id and the import (0: before imports were recorded) of each row. */
  ids: number[];
  batchIds: number[];
  batches: ImportBatch[];
  conflicts: RowConflict[];
}

export interface Kpi {
  minutes: number;
  taxable: number;
  money: number;
  taxMoney: number;
  registered: number;
}
export interface Quality {
  noSalary: number;
  unmatched: number;
  late: number;
  unregistered: number;
}
export interface SummaryRow {
  employeeId: number;
  code: string;
  name: string;
  deptId: number;
  deptName: string;
  hourly: number;
  count: number;
  minutes: number;
  dayExcess: number;
  monthExcess: number;
  yearExcess: number;
  taxable: number;
  money: number;
  taxMoney: number;
  yearToDate: number;
  pendingMinutes: number;
  pendingMoney: number;
}
export interface SegmentRow {
  day: string;
  band: number;
  type: string;
  coef: number;
  minutes: number;
  dayExcess: number;
  monthExcess: number;
  yearExcess: number;
  taxable: number;
  money: number;
  taxMoney: number;
}
export interface DetailRow {
  index: number;
  employeeId: number;
  code: string;
  name: string;
  deptName: string;
  day: string;
  weekday: number;
  start: string;
  end: string;
  presentFrom: string;
  presentTo: string;
  minutes: number;
  types: string[];
  dayExcess: number;
  monthExcess: number;
  yearExcess: number;
  taxable: number;
  money: number;
  taxMoney: number;
  status: string;
  note: string;
  late: boolean;
  extra: number;
  segments: SegmentRow[];
  /** The row of the OT file, which an approval is recorded against. */
  rowId: number;
  /** Overtime worked without clocking: the part with no attendance waits for approval and is paid only once approved. */
  noClock: boolean;
  unclocked: UnclockedPart[];
  unclockedAll: boolean;
  unclockedPaid: boolean;
  unclockedStale: boolean;
  unclockedMinutes: number;
  unclockedMoney: number;
  unclockedTaxMoney: number;
}
export interface UnclockedPart {
  start: string;
  end: string;
  minutes: number;
}
export interface UnregisteredRow {
  code: string;
  name: string;
  day: string;
  from: string;
  to: string;
  minutes: number;
}
export interface Report {
  month: number;
  months: number[];
  firstDay: string;
  kpi: Kpi;
  quality: Quality;
  summary: SummaryRow[];
  details: DetailRow[];
  unregistered: UnregisteredRow[];
}

/** One line of the activity log; `detail` is the data before and after as JSON, or empty. */
export interface LogEntry {
  id: number;
  at: string;
  action: string;
  entity: string;
  subject: string;
  summary: string;
  detail: string;
}

export type SeedPart = "departments" | "employees" | "ot" | "bcc";
export interface DataState {
  empty: boolean;
  pristine: boolean;
}

/** A question the person must answer now and then, with its choices. */
export interface QuizQuestion {
  id: number;
  text: string;
  options: string[];
}

/** Which version runs, which is the newest published one, and where its notes are. */
export interface UpdateInfo {
  current: string;
  latest: string;
  newer: boolean;
  page: string;
}
