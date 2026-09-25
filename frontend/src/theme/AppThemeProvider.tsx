import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { CssBaseline, GlobalStyles, ThemeProvider, useMediaQuery } from "@mui/material";
import { useEffect, useMemo, type PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { prefixer } from "stylis";
import rtlPlugin from "stylis-plugin-rtl";

import { directionOf } from "../i18n";
import { useColorModeStore } from "./colorMode";
import { createAppTheme } from "./theme";

// Deux caches Emotion : en arabe, le plugin RTL inverse automatiquement marges, bordures et alignements.
const ltrCache = createCache({ key: "mui" });
const rtlCache = createCache({ key: "mui-rtl", stylisPlugins: [prefixer, rtlPlugin] });

export function AppThemeProvider({ children }: PropsWithChildren) {
  const { i18n } = useTranslation();
  const direction = directionOf(i18n.language);
  const colorMode = useColorModeStore((state) => state.mode);
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)", { noSsr: true });
  const paletteMode = colorMode === "system" ? (prefersDark ? "dark" : "light") : colorMode;
  const theme = useMemo(() => createAppTheme(direction, paletteMode), [direction, paletteMode]);

  useEffect(() => {
    document.documentElement.lang = i18n.language;
    document.documentElement.dir = direction;
  }, [direction, i18n.language]);

  useEffect(() => {
    // Barres de défilement et contrôles natifs du navigateur assortis au mode.
    document.documentElement.style.colorScheme = paletteMode;
  }, [paletteMode]);

  return (
    <CacheProvider value={direction === "rtl" ? rtlCache : ltrCache}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        {/* Les cartes Leaflet gardent l'orientation géographique habituelle. */}
        <GlobalStyles styles={{ ".leaflet-container": { direction: "ltr" } }} />
        {children}
      </ThemeProvider>
    </CacheProvider>
  );
}
