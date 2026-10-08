import { alpha, createTheme, type Direction, type PaletteMode, type PaletteOptions } from "@mui/material/styles";

declare module "@mui/material/styles" {
  interface Palette {
    farm: {
      sidebar: string;
      earth: string;
      warm: string;
    };
    // Chart series (one per cow…): always taken in this order, never cycled.
    chart: { series: string[] };
  }

  interface PaletteOptions {
    farm?: {
      sidebar?: string;
      earth?: string;
      warm?: string;
    };
    chart?: { series: string[] };
  }
}

const latinFontStack =
  'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
const arabicFontStack = `"Noto Sans Arabic", ${latinFontStack}`;

// Tokens de mouvement, partagés par toutes les animations (aucune durée en dur ailleurs).
export const motion = {
  duration: {
    quick: 140,
    base: 260,
    page: 420,
  },
  easing: {
    standard: "cubic-bezier(0.2, 0, 0, 1)",
    decelerate: "cubic-bezier(0.05, 0.7, 0.1, 1)",
  },
} as const;

// Palettes des deux modes. Le sombre garde l'identité verte, avec des couleurs
// éclaircies pour rester lisibles (contraste WCAG AA) sur fond foncé.
const palettes: Record<PaletteMode, PaletteOptions> = {
  light: {
    mode: "light",
    primary: {
      main: "#2f6f4f",
      light: "#5b9971",
      dark: "#173e2b",
      contrastText: "#FFFFFF",
    },
    secondary: {
      main: "#b7834c",
      contrastText: "#FFFFFF",
    },
    background: {
      default: "#edf1e7",
      paper: "#fffdf8",
    },
    success: {
      main: "#22C55E",
    },
    warning: {
      main: "#F59E0B",
    },
    error: {
      main: "#DC2626",
    },
    info: {
      main: "#3B82F6",
    },
    farm: {
      sidebar: "#173e2b",
      earth: "#b7834c",
      warm: "#f4ead8",
    },
    // Validées sur le fond #fffdf8 (daltonisme et lisibilité) ; 3 sont sous 3:1 de
    // contraste : les graphiques ont toujours une légende et une vue en tableau.
    chart: { series: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4", "#008300", "#4a3aa7", "#e34948"] },
  },
  dark: {
    mode: "dark",
    primary: {
      main: "#7cc49a",
      light: "#a3dbb9",
      dark: "#1f4a34",
      contrastText: "#0d2418",
    },
    secondary: {
      main: "#dcaa72",
      contrastText: "#2a1a08",
    },
    background: {
      default: "#0f1511",
      paper: "#18211c",
    },
    text: {
      primary: "#e8efe9",
      secondary: "#a9b8ad",
    },
    divider: "rgba(232, 239, 233, 0.14)",
    success: {
      main: "#4ade80",
    },
    warning: {
      main: "#fbbf24",
    },
    error: {
      main: "#f87171",
    },
    info: {
      main: "#60a5fa",
    },
    farm: {
      sidebar: "#0c1a12",
      earth: "#dcaa72",
      warm: "#2a2419",
    },
    // Les mêmes teintes, éclaircies pour le fond #18211c (toutes au-dessus de 3:1).
    chart: { series: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181", "#008300", "#9085e9", "#e66767"] },
  },
};

export const createAppTheme = (direction: Direction, mode: PaletteMode = "light") => createTheme({
  direction,
  palette: palettes[mode],
  shape: {
    borderRadius: 14,
  },
  typography: {
    fontFamily: direction === "rtl" ? arabicFontStack : latinFontStack,
    h4: {
      fontWeight: 700,
      letterSpacing: 0,
    },
    h5: {
      fontWeight: 700,
      letterSpacing: 0,
    },
    h6: {
      fontWeight: 700,
      letterSpacing: 0,
    },
    button: {
      textTransform: "none",
      fontWeight: 700,
      letterSpacing: 0,
    },
  },
  components: {
    // Thin rounded scrollbars in the theme's colour, no arrows, on a transparent track.
    MuiCssBaseline: {
      styleOverrides: (theme) => {
        const dark = theme.palette.mode === "dark";
        const thumb = alpha(theme.palette.primary.main, dark ? 0.5 : 0.35);
        const thumbHover = alpha(theme.palette.primary.main, dark ? 0.75 : 0.6);
        return {
          "*": { scrollbarWidth: "thin", scrollbarColor: `${thumb} transparent` },
          "*::-webkit-scrollbar": { width: 10, height: 10 },
          "*::-webkit-scrollbar-track, *::-webkit-scrollbar-corner": { background: "transparent" },
          "*::-webkit-scrollbar-button": { display: "none" },
          "*::-webkit-scrollbar-thumb": {
            backgroundColor: thumb,
            borderRadius: 999,
            border: "2px solid transparent",
            backgroundClip: "content-box",
          },
          "*::-webkit-scrollbar-thumb:hover": { backgroundColor: thumbHover },
        };
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          borderRadius: 14,
        },
      },
    },
    MuiButton: {
      defaultProps: {
        disableElevation: true,
      },
      styleOverrides: {
        root: ({ theme }) => ({
          borderRadius: 12,
          minHeight: 44,
          minWidth: 120,
          padding: "10px 18px",
          flexShrink: 0,
          whiteSpace: "normal",
          textAlign: "center",
          boxShadow: "none",
          lineHeight: 1.25,
          fontWeight: 700,
          transition: "background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease, transform 160ms ease, color 160ms ease",
          "&:active": {
            transform: "translateY(1px)",
          },
          // Keyboard: a clear ring, never removed.
          "&.Mui-focusVisible": {
            outline: `3px solid ${alpha(theme.palette.primary.main, 0.35)}`,
            outlineOffset: 2,
          },
          "&.Mui-disabled": {
            opacity: 0.55,
          },
        }),
        contained: ({ theme, ownerState }) => {
          const dark = theme.palette.mode === "dark";
          const tone = ownerState.color && ownerState.color !== "inherit" ? theme.palette[ownerState.color] : theme.palette.primary;
          return {
            backgroundImage: `linear-gradient(180deg, ${alpha(theme.palette.common.white, dark ? 0.06 : 0.12)}, ${alpha(theme.palette.common.white, 0)})`,
            boxShadow: `0 1px 2px ${alpha(theme.palette.common.black, 0.12)}, 0 4px 12px ${alpha(tone.main, dark ? 0.35 : 0.22)}`,
            "&:hover": {
              backgroundColor: tone.dark,
              boxShadow: `0 2px 4px ${alpha(theme.palette.common.black, 0.14)}, 0 8px 18px ${alpha(tone.main, dark ? 0.45 : 0.28)}`,
              transform: "translateY(-1px)",
            },
            "&:active": {
              transform: "translateY(0)",
              boxShadow: `0 1px 2px ${alpha(theme.palette.common.black, 0.16)}`,
            },
            "&.Mui-disabled": {
              backgroundImage: "none",
              boxShadow: "none",
            },
          };
        },
        outlined: ({ theme, ownerState }) => {
          const tone = ownerState.color && ownerState.color !== "inherit" ? theme.palette[ownerState.color] : theme.palette.primary;
          return {
            borderWidth: 1.5,
            borderColor: alpha(tone.main, theme.palette.mode === "dark" ? 0.55 : 0.4),
            backgroundColor: theme.palette.background.paper,
            boxShadow: `0 1px 2px ${alpha(theme.palette.common.black, 0.05)}`,
            "&:hover": {
              borderWidth: 1.5,
              borderColor: tone.main,
              backgroundColor: alpha(tone.main, theme.palette.mode === "dark" ? 0.14 : 0.06),
            },
          };
        },
        text: ({ theme, ownerState }) => {
          const tone = ownerState.color && ownerState.color !== "inherit" ? theme.palette[ownerState.color] : theme.palette.primary;
          return {
            minWidth: "auto",
            paddingInline: 12,
            "&:hover": {
              backgroundColor: alpha(tone.main, theme.palette.mode === "dark" ? 0.14 : 0.08),
            },
          };
        },
        sizeSmall: {
          minHeight: 38,
          minWidth: 88,
          padding: "7px 13px",
          borderRadius: 10,
          fontSize: "0.875rem",
        },
        sizeLarge: {
          minHeight: 52,
          padding: "13px 24px",
          borderRadius: 14,
          fontSize: "1.0625rem",
        },
        startIcon: {
          marginRight: 8,
          "& > *:nth-of-type(1)": { fontSize: 20 },
        },
        endIcon: {
          marginLeft: 8,
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: ({ theme }) => ({
          width: 44,
          height: 44,
          borderRadius: 12,
          transition: "background-color 160ms ease, transform 160ms ease, color 160ms ease",
          "&:hover": {
            backgroundColor: alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.16 : 0.08),
          },
          "&:active": {
            transform: "translateY(1px)",
          },
          "&.Mui-focusVisible": {
            outline: `3px solid ${alpha(theme.palette.primary.main, 0.35)}`,
            outlineOffset: 1,
          },
        }),
        sizeSmall: {
          width: 36,
          height: 36,
          borderRadius: 10,
        },
      },
    },
    MuiToggleButton: {
      styleOverrides: {
        root: ({ theme }) => ({
          minHeight: 44,
          borderRadius: 12,
          textTransform: "none",
          fontWeight: 700,
          "&.Mui-selected": {
            backgroundColor: alpha(theme.palette.primary.main, theme.palette.mode === "dark" ? 0.24 : 0.12),
            color: theme.palette.primary.main,
          },
        }),
      },
    },
    MuiFab: {
      styleOverrides: {
        root: {
          textTransform: "none",
          fontWeight: 700,
        },
      },
    },
  },
});
