import { useApp } from "../state/AppState";

/** The remark at the top of a settings screen after a change that affects the calculation, with a link to it. */
export function ChangeNotice({ view }: { view: string }) {
  const { notice } = useApp();
  if (notice?.view !== view) return null;
  return (
    <div className="alert info" role="status">
      {notice.text} Tính OT sẽ tính lại theo thay đổi này. <a className="link" href="#tinh-ot">Xem Tính OT</a>
    </div>
  );
}
