import AgricultureIcon from "@mui/icons-material/Agriculture";
import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import { useTranslation } from "react-i18next";

/** One button per farm, plus « Toutes les fermes » (value ""): the list below shows only
 * the chosen farm. Hidden when there is a single farm (nothing to choose). */
export function FarmFilterButtons({ farms, value, onChange }: {
  farms: Array<{ id: string; name: string }>;
  value: string;
  onChange: (farmId: string) => void;
}) {
  const { t } = useTranslation();
  if (farms.length < 2) return null;
  return (
    <ToggleButtonGroup
      exclusive
      value={value}
      onChange={(_, next: string | null) => onChange(next ?? "")}
      aria-label={t("common.farmFilter")}
      sx={{ flexWrap: "wrap", gap: 1, "& .MuiToggleButtonGroup-grouped": { border: 1, borderColor: "divider", borderRadius: 2, m: 0 } }}
    >
      <ToggleButton value="" sx={{ minHeight: 44, px: 2, textTransform: "none", fontWeight: 700 }}>{t("common.allFarms")}</ToggleButton>
      {farms.map((farm) => (
        <ToggleButton key={farm.id} value={farm.id} sx={{ minHeight: 44, px: 2, gap: 0.75, textTransform: "none", fontWeight: 700 }}>
          <AgricultureIcon fontSize="small" />
          {farm.name}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
