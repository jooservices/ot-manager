import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { useState } from "react";
import { MoneyInput } from "./MoneyInput";

function Host() {
  const [v, setV] = useState("");
  return <MoneyInput name="salary" value={v} onChange={setV} />;
}

describe("MoneyInput", () => {
  it("groups the digits as they are typed and keeps only digits", async () => {
    render(<Host />);
    const box = screen.getByRole("textbox");
    await userEvent.type(box, "12000a000");
    expect(box).toHaveValue("12.000.000");
    await userEvent.clear(box);
    expect(box).toHaveValue("");
  });
});
