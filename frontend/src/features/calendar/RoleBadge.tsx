import AdminPanelSettingsOutlinedIcon from "@mui/icons-material/AdminPanelSettingsOutlined";
import AgricultureOutlinedIcon from "@mui/icons-material/AgricultureOutlined";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import HomeWorkOutlinedIcon from "@mui/icons-material/HomeWorkOutlined";
import ManageAccountsOutlinedIcon from "@mui/icons-material/ManageAccountsOutlined";
import MedicalServicesOutlinedIcon from "@mui/icons-material/MedicalServicesOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import { Box } from "@mui/material";
import { alpha } from "@mui/material/styles";
import type { ReactElement } from "react";

import { roleColors } from "../../components/brand/brandColors";
import { useFormatters } from "../../i18n/format";

const ICONS: Record<string, ReactElement> = {
  FARM_OWNER: <HomeWorkOutlinedIcon fontSize="inherit" />,
  FARM_MANAGER: <ManageAccountsOutlinedIcon fontSize="inherit" />,
  FARM_WORKER: <AgricultureOutlinedIcon fontSize="inherit" />,
  VETERINARIAN: <MedicalServicesOutlinedIcon fontSize="inherit" />,
  READ_ONLY: <VisibilityOutlinedIcon fontSize="inherit" />,
  SYSTEM_ADMIN: <AdminPanelSettingsOutlinedIcon fontSize="inherit" />,
};

function roleColor(role: string | null | undefined): string {
  return roleColors[(role ?? "UNKNOWN") as keyof typeof roleColors] ?? roleColors.UNKNOWN;
}

/** A role, as colour + icon + name (never the colour alone); `count` for a day cell. */
export function RoleBadge({ role, count, compact = false }: { role: string | null; count?: number; compact?: boolean }) {
  const { enumLabel } = useFormatters();
  const color = roleColor(role);
  const label = role ? enumLabel("role", role) : "—";
  return (
    <Box
      component="span"
      title={count === undefined ? label : `${label} : ${count}`}
      sx={(theme) => ({
        display: "inline-flex",
        alignItems: "center",
        gap: 0.5,
        maxWidth: "100%",
        px: 0.75,
        py: 0.25,
        borderRadius: 1,
        fontSize: compact ? "0.75rem" : "0.8125rem",
        fontWeight: 700,
        lineHeight: 1.4,
        color: theme.palette.mode === "dark" ? theme.palette.common.white : color,
        bgcolor: alpha(color, theme.palette.mode === "dark" ? 0.45 : 0.1),
        border: 1,
        borderColor: alpha(color, 0.45),
        whiteSpace: "nowrap",
        overflow: "hidden",
      })}
    >
      <Box component="span" sx={{ display: "inline-flex", fontSize: "1rem" }} aria-hidden>
        {ICONS[role ?? ""] ?? <HelpOutlineIcon fontSize="inherit" />}
      </Box>
      <Box component="span" sx={{ overflow: "hidden", textOverflow: "ellipsis" }}>
        {compact ? null : label}
        {count !== undefined ? <>{compact ? "" : " · "}{count}</> : null}
      </Box>
      {compact ? <Box component="span" sx={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{label}</Box> : null}
    </Box>
  );
}
