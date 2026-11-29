import type { ReactNode } from "react";
import { Box, Typography } from "@mui/material";

/** The title and the one-line description every screen starts with, then its content 16px below. */
export function Page({ title, sub, actions, children }: { title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 4 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h1" component="h1">{title}</Typography>
          {sub && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{sub}</Typography>}
        </Box>
        {actions}
      </Box>
      {children}
    </Box>
  );
}
