import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from "@mui/material";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { changeUserPassword, updateUser } from "../../api/usersApi";
import type { User } from "../../types/auth";

/** The system administrator edits any account's name, e-mail, phone and, if given, password. */
export function EditAccountDialog({ account, onClose }: { account: User; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState(account.full_name);
  const [email, setEmail] = useState(account.email);
  const [phone, setPhone] = useState(account.phone ?? "");
  // Left empty, the password stays as it is.
  const [password, setPassword] = useState("");
  const passwordTooShort = password.length > 0 && password.length < 8;
  const save = useMutation({
    mutationFn: async () => {
      await updateUser(account.id, { full_name: fullName.trim(), email: email.trim(), phone: phone.trim() });
      if (password) await changeUserPassword(account.id, password);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["users"] });
      onClose();
    },
  });
  const conflict = axios.isAxiosError(save.error) && save.error.response?.status === 409;

  return (
    <Dialog open onClose={save.isPending ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>{t("users.editAccountTitle", { name: account.full_name })}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField label={t("common.fullName")} value={fullName} onChange={(event) => setFullName(event.target.value)} required />
          <TextField label={t("common.email")} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <TextField label={t("profile.phone")} value={phone} onChange={(event) => setPhone(event.target.value)} inputProps={{ inputMode: "tel", dir: "ltr" }} />
          <TextField
            label={t("users.newPassword")}
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete="new-password"
            error={passwordTooShort}
            helperText={passwordTooShort ? t("users.passwordTooShort") : t("users.passwordUnchanged")}
          />
          {save.isError ? <Alert severity="error">{conflict ? t("users.emailTaken") : t("users.updateError")}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={save.isPending} sx={{ minHeight: 44 }}>{t("documents.cancel")}</Button>
        <Button variant="contained" onClick={() => save.mutate()} disabled={fullName.trim().length < 2 || !email.trim() || passwordTooShort || save.isPending} sx={{ minHeight: 44 }}>
          {t("users.saveChanges")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
