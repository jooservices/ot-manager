import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { summaryRow } from "../test/fixtures";
import { exerciseTable, renderScreen, stubApi } from "../test/helpers";
import { DepartmentOt, byDepartment } from "./DepartmentOt";

describe("byDepartment", () => {
  it("adds up the people of each department and counts those without one together", () => {
    const rows = [
      summaryRow(),
      summaryRow({ employeeId: 2, minutes: 0, money: 0, taxMoney: 0, taxable: 0 }),
      summaryRow({ employeeId: 3, deptName: "", minutes: 60, money: 90_000, taxMoney: 0, taxable: 0 }),
    ];
    const totals = byDepartment(rows);
    expect(totals).toHaveLength(2);
    expect(totals[0]).toMatchObject({ name: "Phòng Bảo trì", people: 2, withOt: 1, minutes: 150, money: 375_000, taxMoney: 75_000 });
    expect(totals[1]).toMatchObject({ name: "Chưa thuộc phòng nào", people: 1, withOt: 1, minutes: 60 });
  });
});

describe("DepartmentOt", () => {
  it("shows one row per department with the totals", async () => {
    stubApi();
    renderScreen(<section className="card"><DepartmentOt rows={[summaryRow(), summaryRow({ employeeId: 2, deptName: "Phòng Kho", minutes: 60, money: 90_000, taxMoney: 0, taxable: 0 })]} /></section>);
    const table = await screen.findByRole("table", { name: "Theo phòng ban" });
    expect(within(table).getByText("Phòng Bảo trì")).toBeVisible();
    expect(within(table).getByText("Phòng Kho")).toBeVisible();
    expect(within(table).getByText("465.000")).toBeVisible();
    await exerciseTable("Theo phòng ban");
  });
});
