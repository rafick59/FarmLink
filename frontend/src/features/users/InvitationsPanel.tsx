import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import MailOutlineIcon from "@mui/icons-material/MailOutline";
import WhatsAppIcon from "@mui/icons-material/WhatsApp";
import {
  Alert,
  Box,
  Button,
  Chip,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  createInvitation,
  getPendingInvitations,
  revokeInvitation,
  type InvitableRole,
  type InvitationCreated,
} from "../../api/invitationsApi";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useFormatters } from "../../i18n/format";

const ROLES: InvitableRole[] = ["VETERINARIAN", "FARM_MANAGER", "FARM_WORKER", "READ_ONLY"];

/** The farm owner invites someone with a single-use code, shared by link or WhatsApp. */
export function InvitationsPanel({ farmId, farmName }: { farmId: string; farmName: string }) {
  const { t } = useTranslation();
  const { enumLabel, formatDateTime } = useFormatters();
  const queryClient = useQueryClient();
  const [role, setRole] = useState<InvitableRole>("VETERINARIAN");
  const [created, setCreated] = useState<InvitationCreated | null>(null);
  const [copied, setCopied] = useState(false);
  const [toRevoke, setToRevoke] = useState<string | null>(null);

  const pending = useQuery({
    queryKey: ["invitations", farmId],
    queryFn: () => getPendingInvitations(farmId),
    enabled: Boolean(farmId),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["invitations", farmId] });
  const create = useMutation({
    mutationFn: () => createInvitation(farmId, role),
    onSuccess: (invitation) => {
      setCreated(invitation);
      setCopied(false);
      void refresh();
    },
  });
  const revoke = useMutation({
    mutationFn: (invitationId: string) => revokeInvitation(farmId, invitationId),
    onSuccess: () => {
      setToRevoke(null);
      void refresh();
    },
  });

  const link = created ? `${window.location.origin}/invitation/${created.code}` : "";
  const message = created
    ? t("invitations.shareMessage", {
        farm: farmName,
        role: enumLabel("role", created.role_name),
        link,
        code: created.code,
      })
    : "";

  return (
    <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
      <Stack spacing={2}>
        <Stack direction="row" spacing={1} alignItems="center">
          <MailOutlineIcon color="primary" />
          <Typography variant="h6">{t("invitations.title")}</Typography>
        </Stack>
        <Typography color="text.secondary">{t("invitations.help")}</Typography>
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
          <TextField select label={t("common.role")} value={role} onChange={(event) => setRole(event.target.value as InvitableRole)} sx={{ minWidth: 220 }}>
            {ROLES.map((value) => <MenuItem key={value} value={value}>{enumLabel("role", value)}</MenuItem>)}
          </TextField>
          <Button variant="contained" onClick={() => create.mutate()} disabled={create.isPending} sx={{ minHeight: 44 }}>
            {t("invitations.create")}
          </Button>
        </Stack>
        {create.isError ? <Alert severity="error">{t("invitations.createError")}</Alert> : null}

        {created ? (
          <Box sx={{ p: 2, borderRadius: 2, bgcolor: "action.hover" }}>
            <Stack spacing={1.25}>
              <Typography variant="body2" color="text.secondary">
                {t("invitations.codeFor", { role: enumLabel("role", created.role_name), date: formatDateTime(created.expires_at) })}
              </Typography>
              <Typography variant="h5" component="p" dir="ltr" sx={{ fontFamily: "monospace", letterSpacing: "0.08em" }}>
                {created.code}
              </Typography>
              <Typography variant="body2" dir="ltr" sx={{ wordBreak: "break-all" }}>{link}</Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                <Button
                  variant="outlined"
                  startIcon={<ContentCopyIcon />}
                  sx={{ minHeight: 44 }}
                  onClick={() => {
                    void navigator.clipboard?.writeText(message).then(() => setCopied(true));
                  }}
                >
                  {copied ? t("invitations.copied") : t("invitations.copy")}
                </Button>
                <Button
                  variant="outlined"
                  startIcon={<WhatsAppIcon />}
                  sx={{ minHeight: 44 }}
                  href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {t("invitations.whatsapp")}
                </Button>
              </Stack>
              <Typography variant="caption" color="text.secondary">{t("invitations.onceOnly")}</Typography>
            </Stack>
          </Box>
        ) : null}

        <Typography fontWeight={700}>{t("invitations.pending")}</Typography>
        {pending.isError ? <Alert severity="error">{t("invitations.loadError")}</Alert> : null}
        {pending.data?.length === 0 ? <Typography color="text.secondary">{t("invitations.none")}</Typography> : null}
        {(pending.data ?? []).map((invitation) => (
          <Stack key={invitation.id} direction={{ xs: "column", sm: "row" }} justifyContent="space-between" alignItems={{ sm: "center" }} spacing={1} sx={{ py: 1, borderTop: 1, borderColor: "divider" }}>
            <Stack direction="row" spacing={1} alignItems="center">
              <Chip size="small" label={enumLabel("role", invitation.role_name)} />
              <Typography variant="body2" color="text.secondary">
                {t("invitations.expires", { date: formatDateTime(invitation.expires_at) })}
              </Typography>
            </Stack>
            <Button color="error" onClick={() => setToRevoke(invitation.id)} sx={{ minHeight: 44 }}>
              {t("invitations.revoke")}
            </Button>
          </Stack>
        ))}
      </Stack>
      <ConfirmDialog
        open={toRevoke !== null}
        title={t("invitations.revokeTitle")}
        message={t("invitations.revokeText")}
        confirmLabel={t("invitations.revoke")}
        cancelLabel={t("documents.cancel")}
        destructive
        pending={revoke.isPending}
        onConfirm={() => toRevoke && revoke.mutate(toRevoke)}
        onClose={() => setToRevoke(null)}
      />
    </Paper>
  );
}
