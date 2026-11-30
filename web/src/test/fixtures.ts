import { DEFAULT_RULES } from "../screens/Rules";
import type { Bootstrap, DetailRow, Report, SummaryRow } from "../types";

export const OT_COLUMNS = ["#", "Họ và Tên", "Trạng thái", "Đơn Vị", "Ngày đăng ký", "Bắt đầu", "Kết thúc", "Số phút đăng ký", "Lý do tăng ca", "Diễn giải", "Người tạo", "Ngày tạo", "Ngày Duyệt", "Người Duyệt", "OT không chấm công"];
export const BCC_COLUMNS = ["Mã NV", "Họ và Tên", "Ngày", "Thứ", "Đăng ký", "Ca", "Ký hiệu", "TG Đến", "TG Về", "Ghi chú", "TG Làm việc", "OT ngày", "OT đêm", ...Array.from({ length: 41 }, (_v, i) => `Cột ${i + 14}`)];

export const boot = (patch: Partial<Bootstrap> = {}): Bootstrap => ({
  departments: [
    { id: 1, key: "BTR", name: "Phòng Bảo trì", satOff: false, sunOff: true, seq: 2, ordinaryCap: 240, people: 2 },
    { id: 2, key: "KHO", name: "Phòng Kho", satOff: true, sunOff: false, seq: 0, ordinaryCap: 0, people: 0 },
  ],
  employees: [
    { id: 1, code: "BTR001", name: "Đặng Thu Hoa", deptId: 1, salary: 12_000_000, hourly: 0, oldCodes: [] },
    { id: 2, code: "BTR002", name: "Trần Minh Duy", deptId: 1, salary: 0, hourly: 80_000, oldCodes: ["OLD002"] },
    { id: 3, code: "", name: "Chưa Phòng", deptId: 0, salary: 0, hourly: 0, oldCodes: [] },
  ],
  holidays: [{ day: "2026-09-02", name: "Quốc khánh", src: "Điều 112 BLLĐ 2019" }, { day: "2026-09-01", name: "Quốc khánh (liền kề)", src: "Điều 112 BLLĐ 2019" }],
  rules: structuredClone(DEFAULT_RULES),
  files: { ot: { loaded: true, name: "1 DS KY OT.xls", rows: 2, months: [202607, 202608] }, bcc: { loaded: true, name: "2 BCC.xls", rows: 2, months: [202607, 202608] } },
  months: [202607, 202608],
  columns: { ot: OT_COLUMNS, bcc: BCC_COLUMNS },
  version: "test",
  quiz: true,
  ...patch,
});

export const summaryRow = (patch: Partial<SummaryRow> = {}): SummaryRow => ({
  employeeId: 1, code: "BTR001", name: "Đặng Thu Hoa", deptId: 1, deptName: "Phòng Bảo trì", hourly: 60_000, count: 1, minutes: 150, dayExcess: 30,
  monthExcess: 0, yearExcess: 0, taxable: 30, money: 375_000, taxMoney: 75_000, yearToDate: 150, pendingMinutes: 0, pendingMoney: 0, ...patch,
});

export const detailRow = (patch: Partial<DetailRow> = {}): DetailRow => ({
  index: 0, employeeId: 1, code: "BTR001", name: "Đặng Thu Hoa", deptName: "Phòng Bảo trì", day: "2026-08-03", weekday: 1, start: "17:30", end: "20:00",
  presentFrom: "17:00", presentTo: "20:30", minutes: 150, types: ["ordinary"], dayExcess: 30, monthExcess: 0, yearExcess: 0, taxable: 30, money: 375_000, taxMoney: 75_000,
  status: "", note: "Đủ giờ duyệt", late: false, extra: 30,
  rowId: 1, noClock: false, unclocked: [], unclockedAll: false, unclockedPaid: false, unclockedStale: false, unclockedMinutes: 0, unclockedMoney: 0, unclockedTaxMoney: 0,
  segments: [
    { day: "2026-08-03", band: 1, type: "ordinary", coef: 1.5, minutes: 120, dayExcess: 0, monthExcess: 0, yearExcess: 0, taxable: 0, money: 300_000, taxMoney: 0 },
    { day: "2026-08-03", band: 2, type: "ordinary", coef: 2.1, minutes: 30, dayExcess: 30, monthExcess: 0, yearExcess: 0, taxable: 30, money: 75_000, taxMoney: 75_000 },
  ],
  ...patch,
});

export const report = (patch: Partial<Report> = {}): Report => ({
  month: 202608,
  months: [202607, 202608],
  firstDay: "2026-07-01",
  kpi: { minutes: 150, taxable: 30, money: 375_000, taxMoney: 75_000, registered: 3 },
  quality: { noSalary: 1, unmatched: 1, late: 1, unregistered: 1 },
  summary: [summaryRow(), summaryRow({ employeeId: 2, code: "BTR002", name: "Trần Minh Duy", minutes: 0, count: 0, money: 0, taxMoney: 0, taxable: 0, dayExcess: 0, yearToDate: 0 }), summaryRow({ employeeId: 3, code: "", name: "Chưa Phòng", deptId: 0, deptName: "", minutes: 0, count: 0, money: 0, taxMoney: 0, taxable: 0, dayExcess: 0, yearToDate: 0 })],
  details: [
    detailRow(),
    detailRow({ index: 1, employeeId: 0, code: "", name: "Người Lạ", deptName: "", minutes: 0, types: [], money: 0, taxMoney: 0, taxable: 0, dayExcess: 0, presentFrom: "", presentTo: "", status: "Không tìm thấy nhân sự", note: "Không tìm thấy nhân sự", extra: 0, segments: [] }),
    detailRow({ index: 2, employeeId: 2, code: "BTR002", name: "Trần Minh Duy", minutes: 60, types: ["rest"], late: true, note: "Thực tế ít hơn giờ duyệt", extra: 0 }),
  ],
  unregistered: [
    { code: "BTR001", name: "Đặng Thu Hoa", day: "2026-08-04", from: "08:00", to: "19:30", minutes: 150 },
    { code: "BTR002", name: "Trần Minh Duy", day: "2026-08-05", from: "17:00", to: "19:00", minutes: 120 },
  ],
  ...patch,
});
