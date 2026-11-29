import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RULES, Rules, isDirty } from "./Rules";
import { boot } from "../test/fixtures";
import { renderScreen, stubApi } from "../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const open = async (onDirty = vi.fn()) => {
  renderScreen(<Rules onDirty={onDirty} />);
  await screen.findByLabelText("Mốc OT tháng (giờ)");
  return onDirty;
};
const edit = async (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  await userEvent.type(field, text);
};

describe("isDirty", () => {
  it("compares the draft with what is saved", () => {
    expect(isDirty(DEFAULT_RULES, structuredClone(DEFAULT_RULES))).toBe(false);
    expect(isDirty({ ...DEFAULT_RULES, monthCapHours: 30 }, DEFAULT_RULES)).toBe(true);
  });
});

describe("Rules", () => {
  it("shows the saved rules and nothing to save", async () => {
    stubApi();
    await open();
    expect(screen.getByLabelText("Mốc OT tháng (giờ)")).toHaveValue("40");
    expect(screen.getByLabelText("Mốc OT ngày thường (giờ)")).toHaveValue("4");
    expect(screen.getAllByLabelText("6h–22h")[0]).toHaveValue("1,5");
    expect(screen.getByRole("button", { name: "Lưu" })).toBeDisabled();
  });

  it("tells the screen when there are unsaved changes", async () => {
    stubApi();
    const onDirty = await open();
    await edit("Mốc OT tháng (giờ)", "30");
    expect(onDirty).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole("button", { name: "Lưu" })).toBeEnabled();
    await userEvent.click(screen.getByRole("button", { name: "Hoàn tác thay đổi" }));
    expect(screen.getByLabelText("Mốc OT tháng (giờ)")).toHaveValue("40");
    expect(onDirty).toHaveBeenLastCalledWith(false);
  });

  it("saves every kind of change", async () => {
    const api = stubApi({ "PUT /api/rules": { body: {} } });
    await open();
    await edit("Mốc OT ngày thường (giờ)", "3");
    await edit("Mốc OT ngày nghỉ (giờ)", "10");
    await edit("Mốc OT ngày lễ (giờ)", "11");
    await edit("Mốc OT năm (giờ)", "150");
    await edit("Giờ chuẩn mỗi tháng", "208");
    await userEvent.clear(screen.getAllByLabelText("6h–22h")[0] as HTMLElement);
    await userEvent.type(screen.getAllByLabelText("6h–22h")[0] as HTMLElement, "1,6");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/rules"));
    const saved = api.bodies[api.calls.indexOf("PUT /api/rules")] as typeof DEFAULT_RULES;
    expect(saved.dayCapHours).toEqual({ ordinary: 3, rest: 10, holiday: 11 });
    expect([saved.yearCapHours, saved.standardHours, saved.coefficients.ordinary[0]]).toEqual([150, 208, 1.6]);
    expect(await screen.findByText(/Đã lưu quy tắc OT/)).toBeVisible();
  });

  it("shows the server's message and keeps the draft", async () => {
    stubApi({ "PUT /api/rules": { status: 400, body: { error: "Quy tắc OT không hợp lệ" } } });
    await open();
    await edit("Mốc OT tháng (giờ)", "0");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Quy tắc OT không hợp lệ")).toBeVisible();
    expect(screen.getByLabelText("Mốc OT tháng (giờ)")).toHaveValue("0");
  });

  it("ignores text that is not a number until it is one", async () => {
    stubApi();
    await open();
    await userEvent.type(screen.getByLabelText("Mốc OT tháng (giờ)"), "abc");
    expect(screen.getByLabelText("Mốc OT tháng (giờ)")).toHaveValue("40abc");
    expect(screen.getByRole("button", { name: "Lưu" })).toBeDisabled();
    await edit("Mốc OT tháng (giờ)", "35");
    expect(screen.getByRole("button", { name: "Lưu" })).toBeEnabled();
  });

  it("puts the defaults back and clears an error", async () => {
    stubApi({ "GET /api/bootstrap": { body: boot({ rules: { ...DEFAULT_RULES, monthCapHours: 30 } }) }, "PUT /api/rules": { status: 400, body: { error: "Lỗi" } } });
    await open();
    await waitFor(() => expect(screen.getByLabelText("Mốc OT tháng (giờ)")).toHaveValue("30"));
    await edit("Mốc OT năm (giờ)", "0");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Lỗi")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Đặt về mặc định" }));
    expect(screen.queryByText("Lỗi")).toBeNull();
    expect(screen.getByLabelText("Mốc OT tháng (giờ)")).toHaveValue("40");
    await userEvent.click(screen.getByRole("button", { name: "Hoàn tác thay đổi" }));
    expect(screen.getByLabelText("Mốc OT tháng (giờ)")).toHaveValue("30");
  });
});
