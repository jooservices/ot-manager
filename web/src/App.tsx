import { useCallback, useState } from "react";
import { Shell } from "./components/Shell";
import { useLocation } from "./lib/route";
import { Calculation } from "./screens/Calculation";
import { Data } from "./screens/Data";
import { Departments } from "./screens/Departments";
import { FileScreen } from "./screens/FileScreen";
import { Holidays } from "./screens/Holidays";
import { RangeOt } from "./screens/RangeOt";
import { Log } from "./screens/Log";
import { People } from "./screens/People";
import { Rules } from "./screens/Rules";
import { useApp } from "./state/AppState";

/** Chooses the screen from the address and wraps it in the shell. */
export function App() {
  const app = useApp();
  const { view, params } = useLocation();
  const [dirty, setDirty] = useState(false);
  const [rulesKey, setRulesKey] = useState(0);
  const discard = useCallback(() => {
    setDirty(false);
    setRulesKey((k) => k + 1);
  }, []);

  if (!app.boot) {
    return <main style={{ padding: 24 }}>{app.loadError ? <div className="alert" role="alert">{app.loadError}</div> : <div className="busy" role="status"><div className="spin" /></div>}</main>;
  }
  return (
    <Shell view={view} dirty={dirty} discard={discard}>
      {app.loadError && <div className="alert" role="alert">{app.loadError}</div>}
      {view === "duyet-ot" && <FileScreen kind="ot" />}
      {view === "cham-cong" && <FileScreen kind="bcc" />}
      {(view === "tinh-ot" || view === "tinh-ot-chi-tiet" || view === "tinh-ot-phong") && <Calculation tab={view} initial={params} />}
      {view === "tinh-ot-nhieu-thang" && <RangeOt />}
      {view === "nhan-su" && <People initial={params} />}
      {view === "phong-ban" && <Departments />}
      {view === "ngay-le" && <Holidays />}
      {view === "quy-tac-ot" && <Rules key={rulesKey} onDirty={setDirty} />}
      {view === "du-lieu" && <Data />}
      {view === "nhat-ky" && <Log />}
    </Shell>
  );
}
