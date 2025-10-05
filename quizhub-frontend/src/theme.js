import { createTheme, alpha } from "@mui/material/styles";

const body = "#1A1A1A";
const card = "#2A2A2A";
const altCard = "#363636";
const textMain = "#FFFFFF";
const textMuted = "#A3A3A3";
const accentGreen = "#16883E";

// light outline seen in the mock (~12% white on dark)
const outline = "rgba(255,255,255,0.12)";

const theme = createTheme({
  palette: {
    mode: "dark",
    background: { default: body, paper: card },
    text: { primary: textMain, secondary: textMuted },
    primary: { main: "#0080FF", light: "#00A3FF", dark: "#0066FF" },
    success: { main: accentGreen },
    divider: outline,
  },
  shape: {
    borderRadius: 16, // card radius
  },
  components: {
    // Default look for "cards/boxes" everywhere
    MuiPaper: {
      defaultProps: { elevation: 0, variant: "outlined" },
      styleOverrides: {
        root: {
          backgroundColor: card,
          border: `1px solid ${outline}`,
          borderRadius: 16,
        },
        outlined: {
          borderColor: outline,
        },
      },
    },
    MuiCard: {
      defaultProps: { elevation: 0, variant: "outlined" },
      styleOverrides: {
        root: {
          backgroundColor: card,
          border: `1px solid ${outline}`,
          borderRadius: 16,
        },
      },
    },
    MuiAppBar: {
      // we'll style the nav via sx, but keep AppBar neutral if used elsewhere
      styleOverrides: { root: { backgroundColor: "transparent" } },
    },
    MuiButton: {
      styleOverrides: {
        root: { textTransform: "none", borderRadius: 10, fontWeight: 600 },
      },
    },
    MuiContainer: {
      styleOverrides: { root: { paddingLeft: 24, paddingRight: 24 } },
    },
  },
});

export default theme;
