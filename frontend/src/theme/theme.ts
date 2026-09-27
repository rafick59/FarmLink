import { alpha, createTheme, type Direction, type PaletteMode, type PaletteOptions } from "@mui/material/styles";

declare module "@mui/material/styles" {
  interface Palette {
    farm: {
      sidebar: string;
      earth: string;
      warm: string;
    };
  }

  interface PaletteOptions {
    farm?: {
      sidebar?: string;
      earth?: string;
      warm?: string;
    };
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
        root: {
          borderRadius: 10,
          minHeight: 40,
          minWidth: 128,
          padding: "8px 16px",
          flexShrink: 0,
          whiteSpace: "normal",
          textAlign: "center",
          boxShadow: "none",
          lineHeight: 1.25,
          transition: "background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease, transform 140ms ease",
          "&:active": {
            transform: "translateY(1px)",
          },
          "&.Mui-disabled": {
            opacity: 0.58,
          },
        },
        contained: ({ theme }) => {
          const dark = theme.palette.mode === "dark";
          const shadow = dark ? theme.palette.common.black : theme.palette.farm.sidebar;
          return {
            boxShadow: `0 4px 10px ${alpha(shadow, dark ? 0.4 : 0.18)}`,
            "&:hover": {
              boxShadow: `0 6px 14px ${alpha(shadow, dark ? 0.5 : 0.24)}`,
            },
          };
        },
        outlined: ({ theme }) => ({
          borderWidth: 1.5,
          backgroundColor: alpha(theme.palette.background.paper, 0.7),
          "&:hover": {
            borderWidth: 1.5,
          },
        }),
        text: {
          minWidth: "auto",
          paddingInline: 10,
        },
        sizeSmall: {
          minHeight: 34,
          minWidth: 88,
          padding: "6px 12px",
          borderRadius: 9,
        },
        sizeLarge: {
          minHeight: 48,
          padding: "12px 22px",
          borderRadius: 11,
        },
        startIcon: {
          marginRight: 7,
        },
        endIcon: {
          marginLeft: 7,
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          width: 40,
          height: 40,
          borderRadius: 10,
          transition: "background-color 140ms ease, transform 140ms ease",
          "&:active": {
            transform: "translateY(1px)",
          },
        },
      },
    },
  },
});
