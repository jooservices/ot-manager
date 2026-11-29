/** Where the legal sources named in the list of holidays can be read. */
const SOURCES: Record<string, string> = {
  "Điều 112 BLLĐ 2019": "https://caselaw.vn/van-ban-phap-luat/328489-bo-luat-lao-dong-so-45-2019-qh14-ngay-20-11-2019-cua-quoc-hoi",
  "NQ 28/2026/QH16": "https://thuvienphapluat.vn/van-ban/Van-hoa-Xa-hoi/Nghi-quyet-28-2026-QH16-phat-trien-van-hoa-Viet-Nam-704355.aspx",
};

/** The address of a source, or "" when it has none (a holiday added by hand has no source to open). */
export const sourceUrl = (source: string): string => SOURCES[source] ?? "";
