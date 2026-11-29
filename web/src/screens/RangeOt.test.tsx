import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { boot, report, summaryRow } from "../test/fixtures";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";
import { RangeOt, addUp } from "./RangeOt";

afterEach(() => vi.unstubAllGlobals());

describe("addUp", () => {
  it("adds the months of each person by id and counts the months with OT", () => {
    const totals = addUp([[summaryRow(), summaryRow({ employeeId: 2, code: "BTR002", name: "Duy", minutes: 0 })], [summaryRow({ minutes: 60, money: 100_000, taxMoney: 0, taxable: 0 })]]);
    expect(totals).toHaveLength(2);
    expect(totals[0]).toMatchObject({ employeeId: 1, months: 2, minutes: 210, money: 475_000, taxMoney: 75_000 });
    expect(totals[1]).toMatchObject({ months: 0, minutes: 0 });
  });
});

describe("RangeOt", () => {
  const routes = () => ({
    "GET /api/bootstrap": { body: boot({ months: [202607, 202608, 202609] }) },
    "GET /api/calculation": { body: report() },
  });

  it("adds up every month by default and narrows to the months chosen", async () => {
    const api = stubApi(routes());
    renderScreen(<RangeOt />);
    const table = await screen.findByRole("table", { name: "Nhiều tháng" });
    await waitFor(() => expect(within(table).getByText("Đặng Thu Hoa")).toBeVisible());
    expect(screen.getByText("3 tháng")).toBeVisible();
    expect(screen.getByText("Tiền OT chịu thuế", { selector: ".kpi span" })).toBeVisible();
    expect(screen.getByText("giờ trong 3 tháng đã chọn")).toBeVisible();
    await exerciseTable("Nhiều tháng");
    for (const m of [202607, 202608, 202609]) expect(api.calls).toContain(`GET /api/calculation?month=${m}`);
    await userEvent.selectOptions(screen.getByLabelText("Từ tháng"), "202608");
    await userEvent.selectOptions(screen.getByLabelText("Đến tháng"), "202608");
    expect(await screen.findByText("1 tháng")).toBeVisible();
  });

  it("takes the range the other way round too, and exports what it shows", async () => {
    stubApi(routes());
    renderScreen(<RangeOt />);
    await screen.findByText("Đặng Thu Hoa");
    await userEvent.selectOptions(screen.getByLabelText("Từ tháng"), "202609");
    await userEvent.selectOptions(screen.getByLabelText("Đến tháng"), "202608");
    expect(await screen.findByText("2 tháng")).toBeVisible();
    const create = vi.fn(() => "blob:range");
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    await userEvent.click(screen.getByRole("button", { name: "Xuất CSV" }));
    expect(create).toHaveBeenCalledTimes(1);
    click.mockRestore();
  });

  it("says why a month could not be calculated", async () => {
    stubApi({ ...routes(), "GET /api/calculation": { status: 500, body: { error: "Không tính được." } } });
    renderScreen(<RangeOt />);
    expect(await screen.findByText("Không tính được.")).toBeVisible();
  });

  it("works with no month at all", async () => {
    stubApi({ "GET /api/bootstrap": { body: boot({ months: [] }) } });
    renderScreen(<RangeOt />);
    expect(await screen.findByText("0 tháng")).toBeVisible();
  });
});
