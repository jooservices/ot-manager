import type { ImportResult } from "../types";

/** What became of the rows of a file: how many it had, how many were imported, and where the others went. */
export function ImportTally({ fileRows, outcome }: { fileRows: number; outcome: ImportResult }) {
  const counted = outcome.added + outcome.existing + outcome.conflicts + outcome.blank;
  return (
    <>
      <table className="tally" aria-label="Kết quả nhập">
        <tbody>
          <tr><th>Số dòng trong file</th><td>{fileRows}</td></tr>
          <tr><th>Nhập thành công</th><td className="ok">{outcome.added}</td></tr>
          <tr><th>Đã có đúng như vậy, bỏ qua</th><td>{outcome.existing}</td></tr>
          <tr><th>Khác dữ liệu đã có, không nhập (đã đánh dấu)</th><td className={outcome.conflicts ? "warn" : undefined}>{outcome.conflicts}</td></tr>
          <tr><th>Dòng trống hoặc tiêu đề nhóm</th><td>{outcome.blank}</td></tr>
        </tbody>
      </table>
      {counted !== fileRows && <p className="sec bad" role="alert">Còn {Math.abs(fileRows - counted)} dòng của file không được tính vào mục nào ở trên. Hãy kiểm tra file trước khi dùng kết quả.</p>}
    </>
  );
}
