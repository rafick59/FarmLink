import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { CssBaseline, GlobalStyles, ThemeProvider } from "@mui/material";
import { useEffect, useMemo, type PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { prefixer } from "stylis";
import rtlPlugin from "stylis-plugin-rtl";

import { directionOf } from "../i18n";
import { createAppTheme } from "./theme";

// Deux caches Emotion : en arabe, le plugin RTL inverse automatiquement marges, bordures et alignements.
const ltrCache = createCache({ key: "mui" });
const rtlCache = createCache({ key: "mui-rtl", stylisPlugins: [prefixer, rtlPlugin] });

export function AppThemeProvider({ children }: PropsWithChildren) {
  const { i18n } = useTranslation();
  const direction = directionOf(i18n.language);
  const theme = useMemo(() => createAppTheme(direction), [direction]);

  useEffect(() => {
    document.documentElement.lang = i18n.language;
    document.documentElement.dir = direction;
  }, [direction, i18n.language]);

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
