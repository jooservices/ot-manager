import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DateTimeField } from "./DateTimeField";
import { TimeField } from "./TimeField";

function Time({ start = "" }: { start?: string }) {
  const [v, setV] = useState(start);
  return <TimeField label="Giờ" value={v} onChange={setV} />;
}
function Both({ start = "" }: { start?: string }) {
  const [v, setV] = useState(start);
  return <><DateTimeField label="Lúc" value={v} onChange={setV} /><output>{v}</output></>;
}

describe("TimeField", () => {
  it("masks digits as hh:mm and marks an impossible time", async () => {
    render(<Time />);
    const box = screen.getByLabelText("Giờ");
    await userEvent.type(box, "0830");
    expect(box).toHaveValue("08:30");
    expect(box).not.toBeInvalid();
    await userEvent.clear(box);
    await userEvent.type(box, "2500");
    expect(box).toBeInvalid();
    await userEvent.clear(box);
    await userEvent.type(box, "1275");
    expect(box).toBeInvalid();
    await userEvent.clear(box);
    await userEvent.type(box, "25");
    expect(box).not.toBeInvalid();
    await userEvent.type(box, "0");
    expect(box).toBeInvalid();
  });

  it("opens the clock and takes the time picked", async () => {
    const show = vi.fn();
    HTMLInputElement.prototype.showPicker = show;
    render(<Time start="08:30" />);
    await userEvent.click(screen.getByRole("button", { name: "Giờ: chọn giờ" }));
    expect(show).toHaveBeenCalled();
    const hidden = document.querySelector('input[type="time"]') as HTMLInputElement;
    expect(hidden).toHaveValue("08:30");
    await userEvent.type(screen.getByLabelText("Giờ"), "{Backspace}{Backspace}{Backspace}{Backspace}{Backspace}");
    expect(hidden).toHaveValue("");
    fireEvent.change(hidden, { target: { value: "17:45" } });
    expect(screen.getByLabelText("Giờ")).toHaveValue("17:45");
    delete (HTMLInputElement.prototype as { showPicker?: unknown }).showPicker;
    await userEvent.click(screen.getByRole("button", { name: "Giờ: chọn giờ" }));
  });
});

describe("DateTimeField", () => {
  it("joins a date and a time", async () => {
    render(<Both start="01/08/2026 09:00" />);
    expect(screen.getByLabelText("Lúc: ngày")).toHaveValue("01/08/2026");
    expect(screen.getByLabelText("Lúc: giờ")).toHaveValue("09:00");
    await userEvent.clear(screen.getByLabelText("Lúc: giờ"));
    expect(screen.getByRole("status")).toHaveTextContent("01/08/2026");
    await userEvent.type(screen.getByLabelText("Lúc: giờ"), "1015");
    expect(screen.getByRole("status")).toHaveTextContent("01/08/2026 10:15");
    await userEvent.clear(screen.getByLabelText("Lúc: ngày"));
    await userEvent.clear(screen.getByLabelText("Lúc: giờ"));
    expect(screen.getByRole("status")).toHaveTextContent("");
  });
});
