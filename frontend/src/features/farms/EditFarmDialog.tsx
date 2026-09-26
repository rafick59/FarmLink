import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Grid, TextField } from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { updateFarm } from "../../api/farmApi";
import type { FarmTopology } from "../../types/operations";

const FIELDS = ["name", "owner_name", "address", "city", "region", "postal_code", "country"] as const;
type Field = (typeof FIELDS)[number];

/** The farm owner (or the administrator) edits the farm's name and address. */
export function EditFarmDialog({ farm, onClose }: { farm: FarmTopology; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [values, setValues] = useState<Record<Field, string>>(() =>
    Object.fromEntries(FIELDS.map((field) => [field, farm[field] ?? ""])) as Record<Field, string>,
  );
  const labels: Record<Field, string> = {
    name: t("farmEdit.name"),
    owner_name: t("farmEdit.ownerName"),
    address: t("farmEdit.address"),
    city: t("farmEdit.city"),
    region: t("farmEdit.region"),
    postal_code: t("farmEdit.postalCode"),
    country: t("farmEdit.country"),
  };
  const save = useMutation({
    mutationFn: () =>
      updateFarm(
        farm.id,
        Object.fromEntries(FIELDS.map((field) => [field, values[field].trim() || null])) as Record<Field, string | null>,
      ),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["farm", farm.id] }),
        queryClient.invalidateQueries({ queryKey: ["operations", "farms"] }),
      ]);
      onClose();
    },
  });

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("farmEdit.title")}</DialogTitle>
      <DialogContent>
        <Grid container spacing={2} sx={{ pt: 1 }}>
          {FIELDS.map((field) => (
            <Grid item xs={12} sm={field === "name" || field === "address" ? 12 : 6} key={field}>
              <TextField
                label={labels[field]}
                value={values[field]}
                onChange={(event) => setValues((current) => ({ ...current, [field]: event.target.value }))}
                required={field === "name"}
                fullWidth
              />
            </Grid>
          ))}
        </Grid>
        {save.isError ? <Alert severity="error" sx={{ mt: 2 }}>{t("farmEdit.saveError")}</Alert> : null}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={save.isPending} sx={{ minHeight: 44 }}>{t("documents.cancel")}</Button>
        <Button variant="contained" onClick={() => save.mutate()} disabled={!values.name.trim() || save.isPending} sx={{ minHeight: 44 }}>
          {t("farmEdit.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
