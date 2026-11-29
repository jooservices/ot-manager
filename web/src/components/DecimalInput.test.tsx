import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import { DecimalInput } from "./DecimalInput";

function Host({ onValue }: { onValue: (n: number) => void }) {
  const [v, setV] = useState(1.5);
  return (
    <>
      <DecimalInput label="Hệ số" value={v} onChange={(n) => { setV(n); onValue(n); }} />
      <button type="button" onClick={() => setV(2.7)}>đặt</button>
    </>
  );
}

describe("DecimalInput", () => {
  it("shows a comma, reads a comma or a dot, and gives NaN for nothing", async () => {
    const seen = vi.fn();
    render(<Host onValue={seen} />);
    const box = screen.getByLabelText("Hệ số");
    expect(box).toHaveValue("1,5");
    await userEvent.clear(box);
    expect(seen).toHaveBeenLastCalledWith(NaN);
    await userEvent.type(box, "1,6");
    expect(seen).toHaveBeenLastCalledWith(1.6);
    await userEvent.clear(box);
    await userEvent.type(box, "1.");
    expect(box).toHaveValue("1.");
  });

  it("follows a value set from outside", async () => {
    render(<Host onValue={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "đặt" }));
    expect(screen.getByLabelText("Hệ số")).toHaveValue("2,7");
  });
});
