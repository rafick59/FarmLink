import { keyframes } from "@emotion/react";
import TranslateIcon from "@mui/icons-material/Translate";
import { Box, Stack, ToggleButton, ToggleButtonGroup } from "@mui/material";
import { alpha } from "@mui/material/styles";
import { useTranslation } from "react-i18next";

import { changeLanguage, languages, type Language } from "../i18n";
import { motion } from "../theme/theme";

// L'icône pivote dans le sens de lecture de la langue choisie.
const iconTurn = keyframes`
  from { transform: rotate(-30deg) scale(0.8); }
  to { transform: none; }
`;

/** Sélecteur FR / العربية. `onDark` pour les fonds sombres (page de connexion). */
export function LanguageSwitcher({ onDark = false }: { onDark?: boolean }) {
  const { t, i18n } = useTranslation();

  return (
    <Stack direction="row" spacing={1} alignItems="center">
      <Box
        key={i18n.language}
        sx={{
          display: { xs: "none", sm: "inline-flex" },
          "@media (prefers-reduced-motion: no-preference)": {
            animation: `${iconTurn} ${motion.duration.base}ms ${motion.easing.decelerate}`,
          },
        }}
      >
        <TranslateIcon aria-hidden fontSize="small" />
      </Box>
      <ToggleButtonGroup
        exclusive
        size="small"
        aria-label={t("language.label")}
        value={i18n.language}
        onChange={(_, value: Language | null) => {
          if (value) changeLanguage(value);
        }}
        sx={(theme) => ({
          "& .MuiToggleButton-root": {
            minHeight: 40,
            minWidth: 44,
            px: 1.5,
            fontWeight: 700,
            textTransform: "none",
            transition: `background-color ${motion.duration.quick}ms ${motion.easing.standard}, color ${motion.duration.quick}ms ${motion.easing.standard}, transform ${motion.duration.quick}ms ${motion.easing.standard}`,
            "&:active": {
              transform: "scale(0.94)",
            },
            ...(onDark && {
              color: alpha(theme.palette.common.white, 0.85),
              borderColor: alpha(theme.palette.common.white, 0.4),
              "&.Mui-selected, &.Mui-selected:hover": {
                color: theme.palette.common.white,
                backgroundColor: alpha(theme.palette.common.white, 0.22),
              },
            }),
          },
        })}
      >
        {languages.map((language) => (
          <ToggleButton key={language} value={language} lang={language} aria-label={t(`language.${language}`)}>
            <Box component="span" sx={{ display: { xs: "none", sm: "inline" } }}>{t(`language.${language}`)}</Box>
            <Box component="span" aria-hidden sx={{ display: { xs: "inline", sm: "none" } }}>{t(`language.${language}Short`)}</Box>
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Stack>
  );
}
