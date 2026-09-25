import CheckIcon from "@mui/icons-material/Check";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import SettingsBrightnessIcon from "@mui/icons-material/SettingsBrightness";
import { IconButton, ListItemIcon, ListItemText, Menu, MenuItem, Tooltip } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { colorModes, useColorModeStore, type ColorMode } from "../theme/colorMode";

const icons: Record<ColorMode, JSX.Element> = {
  light: <LightModeIcon />,
  dark: <DarkModeIcon />,
  system: <SettingsBrightnessIcon />,
};

/** Choix de l'apparence : clair, sombre ou automatique (suit le réglage du téléphone). */
export function ColorModeSwitcher({ onDark = false }: { onDark?: boolean }) {
  const { t } = useTranslation();
  const mode = useColorModeStore((state) => state.mode);
  const setMode = useColorModeStore((state) => state.setMode);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const label = t("colorMode.current", { mode: t(`colorMode.${mode}`) });

  return (
    <>
      <Tooltip title={label}>
        <IconButton
          aria-label={label}
          aria-haspopup="menu"
          aria-expanded={Boolean(anchor)}
          color="inherit"
          onClick={(event) => setAnchor(event.currentTarget)}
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
          {icons[mode]}
        </IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}>
        {colorModes.map((option) => (
          <MenuItem
            key={option}
            selected={option === mode}
            sx={{ minHeight: 48 }}
            onClick={() => {
              setMode(option);
              setAnchor(null);
            }}
          >
            <ListItemIcon>{icons[option]}</ListItemIcon>
            <ListItemText>{t(`colorMode.${option}`)}</ListItemText>
            {option === mode ? <CheckIcon fontSize="small" sx={{ ml: 2 }} /> : null}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
