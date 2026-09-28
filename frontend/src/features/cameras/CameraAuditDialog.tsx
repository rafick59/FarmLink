import { Alert, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import { getCameraAudit, type Camera } from "../../api/camerasApi";
import { useFormatters } from "../../i18n/format";

/** Who did what to a camera, newest first (no secret is ever in it). */
export function CameraAuditDialog({ farmId, camera, onClose }: { farmId: string; camera: Camera | null; onClose: () => void }) {
  const { t } = useTranslation();
  const tx = t as unknown as (key: string, options?: object) => string;
  const { formatDateTime } = useFormatters();
  const journal = useQuery({
    queryKey: ["camera-audit", camera?.id],
    queryFn: () => getCameraAudit(farmId, camera?.id ?? ""),
    enabled: Boolean(camera),
  });
  return (
    <Dialog open={Boolean(camera)} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("cameras.journalTitle", { name: camera?.nom ?? "" })}</DialogTitle>
      <DialogContent>
        {journal.isPending ? <CircularProgress size={24} /> : null}
        {journal.isError ? <Alert severity="error">{t("cameras.errors.generic")}</Alert> : null}
        <Stack component="ul" sx={{ listStyle: "none", p: 0, m: 0 }}>
          {(journal.data ?? []).map((entry) => {
            const ok = entry.details.ok;
            return (
              <Stack component="li" key={entry.id} sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
                <Typography fontWeight={700}>
                  {tx(`cameras.actions.${entry.action}`, { defaultValue: entry.action })}
                  {entry.action === "tested" ? ` — ${ok ? t("cameras.testOk") : String(entry.details.error ?? "")}` : ""}
                </Typography>
                <Typography variant="body2" color="text.secondary">{formatDateTime(entry.created_at)}</Typography>
              </Stack>
            );
          })}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} sx={{ minHeight: 44 }}>{t("cameras.close")}</Button>
      </DialogActions>
    </Dialog>
  );
}
