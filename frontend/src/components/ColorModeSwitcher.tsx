import { keyframes } from "@emotion/react";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import SettingsBrightnessIcon from "@mui/icons-material/SettingsBrightness";
import { Box, IconButton, Tooltip } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useTranslation } from "react-i18next";

import { colorModes, useColorModeStore, type ColorMode } from "../theme/colorMode";
import { motion } from "../theme/theme";

const icons: Record<ColorMode, JSX.Element> = {
  light: <LightModeIcon />,
  dark: <DarkModeIcon />,
  system: <SettingsBrightnessIcon />,
};

// La nouvelle icône pivote et grandit en arrivant, pour rendre le cycle lisible.
const iconEnter = keyframes`
  from { opacity: 0; transform: rotate(-120deg) scale(0.5); }
  to { opacity: 1; transform: none; }
`;

/**
 * Apparence : clair → sombre → automatique, en boucle à chaque clic.
 * Pas de liste déroulante ; le mode courant est donné par l'infobulle et par l'icône.
 */
export function ColorModeSwitcher({ onDark = false }: { onDark?: boolean }) {
  const { t } = useTranslation();
  const mode = useColorModeStore((state) => state.mode);
  const setMode = useColorModeStore((state) => state.setMode);
  const label = t("colorMode.current", { mode: t(`colorMode.${mode}`) });
  const nextMode = colorModes[(colorModes.indexOf(mode) + 1) % colorModes.length];

  return (
    <Tooltip title={label}>
      <IconButton
        aria-label={label}
        color="inherit"
        onClick={() => setMode(nextMode)}
        sx={(theme) => ({
          width: 44,
          height: 44,
          ...(onDark && {
            color: theme.palette.common.white,
            border: 1,
            borderColor: alpha(theme.palette.common.white, 0.4),
          }),
        })}
      >
        {/* La clé remonte l'icône à chaque mode, ce qui rejoue l'animation d'entrée. */}
        <Box
          key={mode}
          component="span"
          sx={{
            display: "inline-flex",
            "@media (prefers-reduced-motion: no-preference)": {
              animation: `${iconEnter} ${motion.duration.base}ms ${motion.easing.decelerate}`,
            },
          }}
        >
          {icons[mode]}
        </Box>
      </IconButton>
    </Tooltip>
  );
}
