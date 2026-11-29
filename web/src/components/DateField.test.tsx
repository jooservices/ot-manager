import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { DateField } from "./DateField";

function Host({ start = "", onValue }: { start?: string; onValue: (v: string) => void }) {
  const [v, setV] = useState(start);
  return (
    <>
      <DateField label="Ngày" value={v} onChange={(x) => { setV(x); onValue(x); }} />
      <button type="button" onClick={() => setV("2026-07-01")}>đặt</button>
    </>
  );
}

describe("DateField", () => {
  it("masks what is typed as dd/mm/yyyy and gives the ISO day once the date is real", async () => {
    const seen = vi.fn();
    render(<Host onValue={seen} />);
    const box = screen.getByLabelText("Ngày");
    await userEvent.type(box, "01072026");
    expect(box).toHaveValue("01/07/2026");
    expect(seen).toHaveBeenLastCalledWith("2026-07-01");
    await userEvent.clear(box);
    expect(seen).toHaveBeenLastCalledWith("");
    await userEvent.type(box, "31022026");
    expect(box).toHaveValue("31/02/2026");
    expect(seen).toHaveBeenLastCalledWith("");
    await userEvent.clear(box);
    await userEvent.type(box, "99992026");
    expect(box).toHaveValue("99/99/2026");
    expect(seen).toHaveBeenLastCalledWith("");
  });

  it("shows a value set from outside and keeps a partial text while it is typed", async () => {
    render(<Host onValue={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Ngày"), "01/0");
    expect(screen.getByLabelText("Ngày")).toHaveValue("01/0");
    await userEvent.click(screen.getByRole("button", { name: "đặt" }));
    expect(screen.getByLabelText("Ngày")).toHaveValue("01/07/2026");
  });

  it("starts from a given day", () => {
    render(<Host start="2026-11-24" onValue={vi.fn()} />);
    expect(screen.getByLabelText("Ngày")).toHaveValue("24/11/2026");
  });

  it("opens the calendar and takes the day picked there", async () => {
    const seen = vi.fn();
    render(<Host onValue={seen} />);
    const show = vi.fn();
    const picker = document.querySelector("input.datepick") as HTMLInputElement;
    Object.defineProperty(picker, "showPicker", { value: show, configurable: true });
    await userEvent.click(screen.getByRole("button", { name: "Ngày: chọn từ lịch" }));
    expect(show).toHaveBeenCalledTimes(1);
    await userEvent.type(picker, "2026-08-09");
    expect(seen).toHaveBeenLastCalledWith("2026-08-09");
    Object.defineProperty(picker, "showPicker", { value: undefined, configurable: true });
    await userEvent.click(screen.getByRole("button", { name: "Ngày: chọn từ lịch" }));
  });
});
