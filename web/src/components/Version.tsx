import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { waitForVersion } from "../lib/update";
import type { UpdateInfo } from "../types";
import { Dialog } from "./Dialog";

/** The button that installs a newer release, after asking. The program restarts itself and the page reloads on it. */
function UpdateButton({ info }: { info: UpdateInfo }) {
  const [asking, setAsking] = useState(false);
  const install = async () => {
    try {
      await api.installUpdate();
    } catch (e) {
      return (e as Error).message; // the interface only ever throws errors it explained
    }
    if (await waitForVersion(info.latest)) window.location.reload();
    return "Đã cài bản mới nhưng ứng dụng chưa khởi động lại. Hãy mở lại OT Manager.";
  };
  return (
    <>
      <button className="btn upd" type="button" onClick={() => setAsking(true)}>Cập nhật lên {info.latest}</button>
      {asking && (
        <Dialog title={`Cập nhật lên ${info.latest}`} submit="Cập nhật" icon="refresh" onClose={() => setAsking(false)} onSubmit={install}>
          <p>Cài {info.latest} thay cho {info.current}. Ứng dụng sẽ tự khởi động lại; dữ liệu nằm trong file riêng nên được giữ nguyên.</p>
          {info.page && <p><a href={info.page} target="_blank" rel="noopener noreferrer">Xem nội dung bản này</a></p>}
        </Dialog>
      )}
    </>
  );
}

/**
 * The version in the bar at the top and, when GitHub has a newer release, the button that installs it. The data
 * is a separate file in the data folder, so an update replaces only the program and never touches it.
 */
export function Version({ version }: { version: string }) {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  useEffect(() => {
    let live = true;
    api.checkUpdate().then((i) => (live ? setInfo(i) : undefined)).catch(() => undefined); // no network is not an error here
    return () => {
      live = false;
    };
  }, []);
  return (
    <>
      <span className="ver" title="Phiên bản đang dùng">{version}</span>
      {info?.newer && <UpdateButton info={info} />}
    </>
  );
}
