import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { boot, detailRow, summaryRow } from "../test/fixtures";
import { PersonOt } from "./PersonOt";
import type { Employee } from "../types";

const employee = (patch: Partial<Employee> = {}): Employee => ({ id: 1, code: "BTR001", name: "Đặng Thu Hoa", deptId: 1, salary: 12_000_000, hourly: 0, oldCodes: [], ...patch });
const show = (e: Employee | undefined, details = [detailRow()]) =>
  render(<PersonOt row={summaryRow()} details={details} employee={e} rules={boot().rules} month="8/2026" onClose={vi.fn()} />);

describe("PersonOt", () => {
  it("prints the explanation of the pay", async () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    show(employee());
    await userEvent.click(screen.getByRole("button", { name: "In phiếu" }));
    expect(print).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("says how the hourly pay comes from the monthly salary", () => {
    show(employee());
    expect(screen.getByText(/12\.000\.000 đ lương tháng ÷ 200 giờ chuẩn = 60\.000 đ\/giờ/)).toBeVisible();
  });

  it("says how much of the monthly cap is used, and when it is close", () => {
    const { unmount } = render(<PersonOt row={summaryRow({ minutes: 150 })} details={[detailRow()]} employee={employee()} rules={boot().rules} month="8/2026" onClose={vi.fn()} />);
    expect(screen.getByText(/2,50 \/ 40 giờ/)).toBeVisible();
    expect(screen.queryByText(/gần hoặc đã chạm mốc/)).toBeNull();
    unmount();
    render(<PersonOt row={summaryRow({ minutes: 2160 })} details={[detailRow()]} employee={employee()} rules={boot().rules} month="8/2026" onClose={vi.fn()} />);
    expect(screen.getByText(/gần hoặc đã chạm mốc/)).toBeVisible();
  });

  it("says when the hourly pay was typed in", () => {
    show(employee({ hourly: 60_000 }));
    expect(screen.getByText(/60\.000 đ\/giờ \(nhập tay\)/)).toBeVisible();
  });

  it("says when there is no salary or no such person", () => {
    show(employee({ salary: 0 }));
    expect(screen.getByText(/chưa có lương nên chưa tính được tiền/)).toBeVisible();
    show(undefined);
    expect(screen.getAllByText(/chưa có lương nên chưa tính được tiền/)).toHaveLength(2);
  });

  it("shows a dash when nobody was present at a registration", () => {
    show(employee(), [detailRow({ presentFrom: "", presentTo: "" })]);
    expect(screen.getAllByRole("cell", { name: "—" }).length).toBeGreaterThan(0);
  });

  it("offers no way on to the registrations of a person who is not in the list", () => {
    render(<PersonOt row={summaryRow({ employeeId: 0 })} details={[]} employee={undefined} rules={boot().rules} month="8/2026" onClose={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Xem từng lần OT/ })).toBeNull();
  });
});
