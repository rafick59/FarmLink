import { create } from "zustand";

export const colorModes = ["light", "dark", "system"] as const;
export type ColorMode = (typeof colorModes)[number];

const storageKey = "farmpulse.colorMode";
// CLAUDE.md : mode clair par défaut, mode sombre supporté.
const defaultMode: ColorMode = "light";

function readStoredMode(): ColorMode {
  try {
    const stored = window.localStorage.getItem(storageKey);
    return (colorModes as readonly string[]).includes(stored ?? "") ? (stored as ColorMode) : defaultMode;
  } catch {
    return defaultMode;
  }
}

type ColorModeState = {
  mode: ColorMode;
  setMode: (mode: ColorMode) => void;
};

export const useColorModeStore = create<ColorModeState>((set) => ({
  mode: readStoredMode(),
  setMode: (mode) => {
    try {
      window.localStorage.setItem(storageKey, mode);
    } catch {
      // Stockage indisponible : le choix reste valable pour la session.
    }
    set({ mode });
  },
}));
