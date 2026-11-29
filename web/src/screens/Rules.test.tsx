import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_RULES, Rules, isDirty, validateRules } from "./Rules";
import { boot } from "../test/fixtures";
import { renderScreen, stubApi } from "../test/helpers";

afterEach(() => vi.unstubAllGlobals());

const open = async (onDirty = vi.fn()) => {
  renderScreen(<Rules onDirty={onDirty} />);
  await screen.findByLabelText(/^Mỗi tháng/);
  return onDirty;
};
const edit = async (label: RegExp | string, text: string) => {
  const field = screen.getByLabelText(label);
  await userEvent.clear(field);
  if (text) await userEvent.type(field, text);
};

describe("isDirty and validateRules", () => {
  it("compares the draft with what is saved", () => {
    expect(isDirty(DEFAULT_RULES, structuredClone(DEFAULT_RULES))).toBe(false);
    expect(isDirty({ ...DEFAULT_RULES, monthCapHours: 30 }, DEFAULT_RULES)).toBe(true);
  });
  it("finds the first thing wrong, in words", () => {
    expect(validateRules(DEFAULT_RULES)).toBe("");
    expect(validateRules({ ...DEFAULT_RULES, monthCapHours: 0 })).toBe("Mọi giá trị phải là số lớn hơn 0.");
    expect(validateRules({ ...DEFAULT_RULES, monthCapHours: NaN })).toBe("Mọi giá trị phải là số lớn hơn 0.");
    expect(validateRules({ ...DEFAULT_RULES, dayCapHours: { ordinary: 25, rest: 12, holiday: 12 } })).toBe("Mốc OT mỗi ngày không được vượt quá 24 giờ.");
    expect(validateRules({ ...DEFAULT_RULES, yearCapHours: 30 })).toBe("Mốc năm phải lớn hơn hoặc bằng mốc tháng.");
  });
  it("refuses values that cannot be right even when they are above zero", () => {
    const coefficients = (first: number) => ({ ...DEFAULT_RULES.coefficients, ordinary: [first, 2.1, 2, 2] as [number, number, number, number] });
    expect(validateRules({ ...DEFAULT_RULES, standardHours: 2700 })).toBe("Số giờ chuẩn mỗi tháng phải từ 1 đến 744 giờ (31 ngày × 24 giờ).");
    expect(validateRules({ ...DEFAULT_RULES, coefficients: coefficients(0.5) })).toBe("Hệ số OT phải từ 1 đến 10.");
    expect(validateRules({ ...DEFAULT_RULES, coefficients: coefficients(100) })).toBe("Hệ số OT phải từ 1 đến 10.");
    expect(validateRules({ ...DEFAULT_RULES, monthCapHours: 6, yearCapHours: 60 })).toBe("Mốc OT mỗi tháng không được nhỏ hơn mốc mỗi ngày.");
    expect(validateRules({ ...DEFAULT_RULES, monthCapHours: 400, yearCapHours: 400 })).toBe("Mốc OT mỗi tháng không được vượt quá 1,5 lần số giờ chuẩn.");
    expect(validateRules({ ...DEFAULT_RULES, yearCapHours: 1000 })).toBe("Mốc OT mỗi năm không được vượt quá 12 lần mốc mỗi tháng.");
  });
});

describe("Rules", () => {
  it("shows the saved rules in the three cards and nothing to save", async () => {
    stubApi();
    await open();
    expect(screen.getByLabelText(/^Mỗi tháng/)).toHaveValue(40);
    expect(screen.getByLabelText(/^Mỗi ngày, ngày thường/)).toHaveValue(4.75);
    expect(screen.getByLabelText("Ngày thường, cột 1")).toHaveValue("1,5");
    expect(screen.getByLabelText(/^Số giờ chuẩn/)).toHaveValue(200);
    expect(screen.getByRole("button", { name: "Lưu" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hủy thay đổi" })).toBeDisabled();
  });

  it("tells the screen when there are unsaved changes and undoes them", async () => {
    stubApi();
    const onDirty = await open();
    await edit(/^Mỗi tháng/, "30");
    expect(onDirty).toHaveBeenLastCalledWith(true);
    await userEvent.click(screen.getByRole("button", { name: "Hủy thay đổi" }));
    expect(screen.getByLabelText(/^Mỗi tháng/)).toHaveValue(40);
    expect(onDirty).toHaveBeenLastCalledWith(false);
  });

  it("saves every kind of change and says the calculation will change", async () => {
    const api = stubApi({ "PUT /api/rules": { body: {} } });
    await open();
    await edit(/^Mỗi ngày, ngày thường/, "3");
    await edit(/^Mỗi ngày, ngày nghỉ/, "10");
    await edit(/^Mỗi ngày, ngày lễ/, "11");
    await edit(/^Mỗi năm/, "150");
    await edit(/^Số giờ chuẩn/, "208");
    await edit("Ngày thường, cột 1", "1,6");
    await edit("Ngày lễ, cột 4", "4");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(api.calls).toContain("PUT /api/rules"));
    const saved = api.bodies[api.calls.indexOf("PUT /api/rules")] as typeof DEFAULT_RULES;
    expect(saved.dayCapHours).toEqual({ ordinary: 3, rest: 10, holiday: 11 });
    expect([saved.yearCapHours, saved.standardHours, saved.coefficients.ordinary[0], saved.coefficients.holiday[3]]).toEqual([150, 208, 1.6, 4]);
    expect(await screen.findByText(/Đã lưu quy tắc OT\. Tính OT sẽ tính lại/)).toBeVisible();
  });

  it("refuses values that are not valid before sending", async () => {
    const api = stubApi();
    await open();
    await edit(/^Mỗi tháng/, "");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Mọi giá trị phải là số lớn hơn 0.")).toBeVisible();
    await edit(/^Mỗi tháng/, "50");
    expect(screen.queryByText("Mọi giá trị phải là số lớn hơn 0.")).toBeNull();
    expect(api.calls.some((c) => c.startsWith("PUT"))).toBe(false);
  });

  it("says what is wrong while the person types, before Lưu", async () => {
    stubApi();
    await open();
    await edit(/^Số giờ chuẩn/, "2700");
    expect(await screen.findByText("Số giờ chuẩn mỗi tháng phải từ 1 đến 744 giờ (31 ngày × 24 giờ).")).toBeVisible();
    await edit(/^Số giờ chuẩn/, "176");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the server's message and keeps the draft", async () => {
    stubApi({ "PUT /api/rules": { status: 400, body: { error: "Quy tắc OT không hợp lệ" } } });
    await open();
    await edit(/^Mỗi tháng/, "30");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Quy tắc OT không hợp lệ")).toBeVisible();
    expect(screen.getByLabelText(/^Mỗi tháng/)).toHaveValue(30);
  });

  it("puts the defaults back, clearing an error, and undoes that", async () => {
    stubApi({ "GET /api/bootstrap": { body: boot({ rules: { ...DEFAULT_RULES, monthCapHours: 30 } }) } });
    await open();
    await waitFor(() => expect(screen.getByLabelText(/^Mỗi tháng/)).toHaveValue(30));
    await edit(/^Mỗi năm/, "0");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText("Mọi giá trị phải là số lớn hơn 0.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Khôi phục mặc định" }));
    expect(screen.queryByText("Mọi giá trị phải là số lớn hơn 0.")).toBeNull();
    expect(screen.getByLabelText(/^Mỗi tháng/)).toHaveValue(40);
    expect(await screen.findByText("Đã đưa về giá trị mặc định. Bấm Lưu để áp dụng.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Hủy thay đổi" }));
    expect(screen.getByLabelText(/^Mỗi tháng/)).toHaveValue(30);
  });
});
