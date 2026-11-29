/** The tabs of the calculation: per person, per registration, per department, over several months. */
export type CalcTab = "tinh-ot" | "tinh-ot-chi-tiet" | "tinh-ot-phong" | "tinh-ot-nhieu-thang";

const TABS: [CalcTab, string][] = [
  ["tinh-ot", "Tổng hợp theo người"],
  ["tinh-ot-chi-tiet", "Chi tiết từng lần OT"],
  ["tinh-ot-phong", "Theo phòng ban"],
  ["tinh-ot-nhieu-thang", "Nhiều tháng"],
];

export function CalcTabs({ tab }: { tab: CalcTab }) {
  return (
    <div className="tabs" role="tablist">
      {TABS.map(([id, label]) => <a key={id} href={`#${id}`} aria-current={tab === id ? "page" : undefined}>{label}</a>)}
    </div>
  );
}
