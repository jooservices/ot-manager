import { useCallback, useState } from "react";
import { Alert, Box, CircularProgress, Container } from "@mui/material";
import { Shell } from "./components/Shell";
import { useLocation } from "./lib/route";
import { Calculation } from "./screens/Calculation";
import { Departments } from "./screens/Departments";
import { FileScreen } from "./screens/FileScreen";
import { Holidays } from "./screens/Holidays";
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
    return (
      <Container sx={{ py: 12, textAlign: "center" }}>
        {app.loadError ? <Alert severity="error">{app.loadError}</Alert> : <CircularProgress aria-label="Đang tải" />}
      </Container>
    );
  }
  return (
    <Shell view={view} dirty={dirty} discard={discard}>
      {app.loadError && <Alert severity="error" sx={{ mb: 4 }}>{app.loadError}</Alert>}
      <Box>
        {view === "duyet-ot" && <FileScreen kind="ot" />}
        {view === "cham-cong" && <FileScreen kind="bcc" />}
        {(view === "tinh-ot" || view === "tinh-ot-chi-tiet") && <Calculation tab={view} initial={params} />}
        {view === "nhan-su" && <People initial={params} />}
        {view === "phong-ban" && <Departments />}
        {view === "ngay-le" && <Holidays />}
        {view === "quy-tac-ot" && <Rules key={rulesKey} onDirty={setDirty} />}
      </Box>
    </Shell>
  );
}
