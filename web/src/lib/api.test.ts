import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "./api";

const reply = (status: number, body?: unknown) =>
  vi.fn().mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));

afterEach(() => vi.unstubAllGlobals());

describe("api", () => {
  it("sends JSON and returns the JSON answer", async () => {
    const fetchMock = reply(200, { id: 1, name: "An" });
    vi.stubGlobal("fetch", fetchMock);
    const result = await api.createEmployee({ name: "An", deptId: 1, salary: 5, hourly: 0 });
    expect(result).toEqual({ id: 1, name: "An" });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/employees");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"name":"An","deptId":1,"salary":5,"hourly":0}');
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
  });
  it("sends no body or header when there is none", async () => {
    const fetchMock = reply(200, { departments: [] });
    vi.stubGlobal("fetch", fetchMock);
    await api.bootstrap();
    const init = (fetchMock.mock.calls[0] as [string, RequestInit])[1];
    expect(init.body).toBeUndefined();
    expect(init.headers).toBeUndefined();
  });
  it("returns nothing for 204", async () => {
    vi.stubGlobal("fetch", reply(204));
    expect(await api.deleteEmployee(3)).toBeUndefined();
  });
  it("throws the message the server gave", async () => {
    vi.stubGlobal("fetch", reply(400, { error: "Nhập họ và tên." }));
    const error = await api.createEmployee({ name: "", deptId: 0, salary: 0, hourly: 0 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe("Nhập họ và tên.");
    expect((error as ApiError).status).toBe(400);
  });
  it("explains a failure that has no message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("oops", { status: 500 })));
    const error = (await api.bootstrap().catch((e: unknown) => e)) as ApiError;
    expect(error.message).toContain("Không kết nối được");
    expect(error.status).toBe(500);
  });
  it("explains a connection that fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("network")));
    const error = (await api.bootstrap().catch((e: unknown) => e)) as ApiError;
    expect(error.status).toBe(0);
  });
  it("builds every route", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify({ key: "ABC", rows: [], count: 1 }), { status: 200 })));
    vi.stubGlobal("fetch", fetchMock);
    await api.suggestKey("Phòng ABC");
    await api.createDepartment({ name: "x", key: "ABC", satOff: false, sunOff: true, ordinaryCap: 0 });
    await api.updateDepartment(2, { name: "x", key: "ABC", satOff: false, sunOff: true, ordinaryCap: 0 });
    await api.deleteDepartment(2);
    await api.updateEmployee(4, { name: "x", deptId: 1, salary: 1, hourly: 0 });
    await api.saveHoliday("2026-01-01", "Tết");
    await api.saveHolidayRange("2026-02-01", "2026-02-03", "Tết");
    await api.deleteHoliday("2026-01-01");
    await api.saveRules({} as never);
    await api.importFile("ot", "ot.xls", [["a"]], "abc");
    await api.clearFile("bcc");
    expect((await api.fileRows("ot", 202607)).rows).toEqual([]);
    await api.resolveRow("bcc", 5, true);
    await api.calculation(202607);
    await api.seed("ot");
    await api.reset();
    await api.state();
    await api.shutdown();
    const calls = fetchMock.mock.calls.map((c) => `${(c[1] as RequestInit).method} ${c[0] as string}`);
    expect(calls).toEqual([
      "GET /api/departments/suggest-key?name=Ph%C3%B2ng%20ABC", "POST /api/departments", "PUT /api/departments/2", "DELETE /api/departments/2",
      "PUT /api/employees/4", "POST /api/holidays", "POST /api/holidays/range", "DELETE /api/holidays/2026-01-01", "PUT /api/rules",
      "POST /api/files/ot", "DELETE /api/files/bcc", "GET /api/data/ot?month=202607", "POST /api/data/bcc/5/resolve", "GET /api/calculation?month=202607", "POST /api/seed/ot", "POST /api/reset", "GET /api/state", "POST /api/shutdown",
    ]);
  });
  it("uploads a backup as raw bytes", async () => {
    const fetchMock = reply(204);
    vi.stubGlobal("fetch", fetchMock);
    await api.restore(new ArrayBuffer(4));
    const init = (fetchMock.mock.calls[0] as [string, RequestInit])[1];
    expect(init.headers).toEqual({ "Content-Type": "application/octet-stream" });
  });
  it("builds the download addresses", () => {
    expect(api.exportUrl(202607)).toBe("/api/export?month=202607");
    expect(api.exportUrl(202607, [1, 3])).toBe("/api/export?month=202607&emp=1,3");
    expect(api.backupUrl).toBe("/api/backup");
  });
});
