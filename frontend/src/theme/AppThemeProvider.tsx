import createCache from "@emotion/cache";
import { CacheProvider, keyframes } from "@emotion/react";
import { CssBaseline, GlobalStyles, ThemeProvider, useMediaQuery } from "@mui/material";
import { useEffect, useMemo, useRef, useState, type PropsWithChildren } from "react";
import { useTranslation } from "react-i18next";
import { prefixer } from "stylis";
import rtlPlugin from "stylis-plugin-rtl";

import { directionOf } from "../i18n";
import { useColorModeStore } from "./colorMode";
import { createAppTheme, motion } from "./theme";

// Deux caches Emotion : en arabe, le plugin RTL inverse automatiquement marges, bordures et alignements.
const ltrCache = createCache({ key: "mui" });
const rtlCache = createCache({ key: "mui-rtl", stylisPlugins: [prefixer, rtlPlugin] });

// La page s'estompe pendant que la mise en page bascule LTR ↔ RTL, puis revient.
const pageFade = keyframes`
  0% { opacity: 1; }
  35% { opacity: 0.25; }
  100% { opacity: 1; }
`;

// Le contenu se remet en place depuis le côté de lecture de la nouvelle langue.
const contentEnter = (from: string) => keyframes`
  from { opacity: 0; transform: translateX(${from}); }
  to { opacity: 1; transform: none; }
`;

const enterFromStart = contentEnter("-18px");
const enterFromEnd = contentEnter("18px");

/**
 * Animation du changement de langue. L'opacité est portée par `#root` : contrairement à
 * `transform` ou `filter`, elle ne crée pas de bloc conteneur et ne décroche donc pas
 * l'en-tête ni le menu latéral, qui sont en `position: fixed`.
 */
const languageSwapStyles = (direction: "ltr" | "rtl") => ({
  "@media (prefers-reduced-motion: no-preference)": {
    "#root": {
      animation: `${pageFade} ${motion.duration.page}ms ${motion.easing.standard}`,
    },
    "#root main": {
      animation: `${direction === "rtl" ? enterFromEnd : enterFromStart} ${Math.round(
        motion.duration.page * 0.7,
      )}ms ${motion.easing.decelerate} ${Math.round(motion.duration.page * 0.3)}ms both`,
    },
  },
});

// Les couleurs glissent d'un mode à l'autre, le temps de la bascule seulement : une
// transition permanente sur `*` perturberait les survols et le premier rendu.
const paletteSwapTransition = {
  // `box-shadow` est repris ici car la règle écrase celle des composants MUI.
  transitionProperty: "background-color, border-color, color, fill, stroke, box-shadow",
  transitionDuration: `${motion.duration.base}ms`,
  transitionTimingFunction: motion.easing.standard,
};

const paletteSwapStyles = {
  "@media (prefers-reduced-motion: no-preference)": {
    // Sélecteur large pour les éléments en portail (dialogues, menus), hors de `#root`.
    "*, *::before, *::after": paletteSwapTransition,
    // Puis via `#root`, dont l'identifiant l'emporte sur les classes `.Mui…`.
    "body, #root, #root *, #root *::before, #root *::after": paletteSwapTransition,
  },
};

export function AppThemeProvider({ children }: PropsWithChildren) {
  const { i18n } = useTranslation();
  const direction = directionOf(i18n.language);
  const colorMode = useColorModeStore((state) => state.mode);
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)", { noSsr: true });
  const paletteMode = colorMode === "system" ? (prefersDark ? "dark" : "light") : colorMode;
  const theme = useMemo(() => createAppTheme(direction, paletteMode), [direction, paletteMode]);

  // `run` change à chaque bascule pour rejouer l'animation ; null = aucune animation en cours.
  const [languageSwap, setLanguageSwap] = useState<number | null>(null);
  const [paletteSwap, setPaletteSwap] = useState(false);
  const previousLanguage = useRef(i18n.language);
  const previousPalette = useRef(paletteMode);
  const swapCount = useRef(0);

  useEffect(() => {
    if (previousLanguage.current === i18n.language) return;
    previousLanguage.current = i18n.language;
    swapCount.current += 1;
    setLanguageSwap(swapCount.current);
    const timer = window.setTimeout(() => setLanguageSwap(null), motion.duration.page);
    return () => window.clearTimeout(timer);
  }, [i18n.language]);

  useEffect(() => {
    if (previousPalette.current === paletteMode) return;
    previousPalette.current = paletteMode;
    setPaletteSwap(true);
    const timer = window.setTimeout(() => setPaletteSwap(false), motion.duration.base);
    return () => window.clearTimeout(timer);
  }, [paletteMode]);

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
        {paletteSwap ? <GlobalStyles styles={paletteSwapStyles} /> : null}
        {/* La clé remonte le style à chaque bascule, ce qui relance l'animation. */}
        {languageSwap ? (
          <GlobalStyles key={languageSwap} styles={languageSwapStyles(direction)} />
        ) : null}
        {children}
      </ThemeProvider>
    </CacheProvider>
  );
}
