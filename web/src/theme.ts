import { createTheme } from "@mui/material/styles";

// The standard MUI dark palette, with one scale of spacing (4, 8, 12, 16, 24) and one scale of type
// (24, 18, 16, 14, 13, 12) used by every screen.
export const theme = createTheme({
  spacing: 4,
  palette: {
    mode: "dark",
    primary: { main: "#90CAF9" },
    background: { default: "#121212", paper: "#1E1E1E" },
  },
  typography: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
    fontSize: 14,
    h1: { fontSize: 24, fontWeight: 500, lineHeight: 1.3 },
    h2: { fontSize: 18, fontWeight: 500, lineHeight: 1.4 },
    h3: { fontSize: 16, fontWeight: 500, lineHeight: 1.4 },
    body1: { fontSize: 14 },
    body2: { fontSize: 13 },
    caption: { fontSize: 12 },
    button: { textTransform: "none", fontSize: 14 },
  },
  shape: { borderRadius: 4 },
  components: {
    MuiButton: { defaultProps: { size: "medium" }, styleOverrides: { root: { height: 36 } } },
    MuiTextField: { defaultProps: { size: "small", variant: "outlined" } },
    MuiSelect: { defaultProps: { size: "small" } },
    MuiTableCell: { styleOverrides: { root: { padding: "0 12px", height: 44, fontSize: 14 }, head: { backgroundColor: "#272727", fontWeight: 500 } } },
    MuiPaper: { styleOverrides: { root: { backgroundImage: "none" } } },
  },
});

/** The gap between blocks and between a title and its content. */
export const GAP = 4; // theme.spacing units: 4 * 4px = 16px
