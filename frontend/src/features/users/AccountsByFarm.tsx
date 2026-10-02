import AgricultureIcon from "@mui/icons-material/Agriculture";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import HowToRegOutlinedIcon from "@mui/icons-material/HowToRegOutlined";
import PersonRemoveOutlinedIcon from "@mui/icons-material/PersonRemoveOutlined";
import SearchIcon from "@mui/icons-material/Search";
import { Box, Button, Chip, InputAdornment, Paper, Stack, TextField, Typography } from "@mui/material";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { useFormatters } from "../../i18n/format";
import type { ListedUser, UserFarmLink } from "../../types/auth";
import { byRoleThenName, searchable } from "./teamOrder";

type Row = { account: ListedUser; link: UserFarmLink };

/** The administrator's accounts, one group per farm (an owner or a veterinarian of several
 * farms appears in each), then the accounts attached to no farm. */
export function AccountsByFarm({ accounts, onEdit, onFarmAccess, busy, accountActions }: {
  accounts: ListedUser[];
  onEdit: (account: ListedUser) => void;
  onFarmAccess: (account: ListedUser, link: UserFarmLink, active: boolean) => void;
  busy: boolean;
  accountActions: (account: ListedUser) => ReactNode;
}) {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const [search, setSearch] = useState("");
  const words = searchable(search).split(/\s+/).filter(Boolean);
  const matches = (account: ListedUser) => {
    const text = searchable([account.full_name, account.email, account.phone, ...account.farms.map((link) => link.farm_name)].join(" "));
    return words.every((word) => text.includes(word));
  };

  const { farms, withoutFarm } = (() => {
    const groups = new Map<string, { name: string; rows: Row[] }>();
    for (const account of accounts.filter(matches)) {
      for (const link of account.farms) {
        const group = groups.get(link.farm_id) ?? { name: link.farm_name, rows: [] };
        group.rows.push({ account, link });
        groups.set(link.farm_id, group);
      }
    }
    return {
      farms: [...groups.entries()]
        .map(([id, group]) => ({ id, name: group.name, rows: byRoleThenName(group.rows, (row) => row.link.role_name, (row) => row.account.full_name) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      withoutFarm: accounts.filter((account) => account.farms.length === 0 && matches(account)).sort((a, b) => a.full_name.localeCompare(b.full_name)),
    };
  })();

  return (
    <Stack spacing={2}>
      <TextField
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t("users.searchPlaceholder")}
        inputProps={{ "aria-label": t("users.search") }}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
        fullWidth
      />
      {farms.length === 0 && withoutFarm.length === 0 ? <Typography color="text.secondary">{t("users.noMatch")}</Typography> : null}
      {farms.map((farm) => (
        <Paper key={farm.id} variant="outlined" sx={{ p: { xs: 1.5, md: 2 } }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
            <AgricultureIcon color="primary" />
            <Typography variant="h6" component="h3">{farm.name}</Typography>
            <Typography color="text.secondary">{t("users.memberCount", { count: farm.rows.length })}</Typography>
          </Stack>
          {farm.rows.map(({ account, link }) => (
            <AccountRow key={`${farm.id}-${account.id}`} account={account} inactive={!link.active} badge={<Chip size="small" variant="outlined" label={enumLabel("role", link.role_name)} />}>
              <Button size="small" variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => onEdit(account)} sx={{ minHeight: 44 }}>{t("users.editUser")}</Button>
              {link.active ? (
                <Button size="small" variant="outlined" startIcon={<PersonRemoveOutlinedIcon />} disabled={busy} onClick={() => onFarmAccess(account, link, false)} sx={{ minHeight: 44 }}>{t("users.removeFromFarm")}</Button>
              ) : (
                <Button size="small" variant="outlined" startIcon={<HowToRegOutlinedIcon />} disabled={busy} onClick={() => onFarmAccess(account, link, true)} sx={{ minHeight: 44 }}>{t("users.backOnFarm")}</Button>
              )}
              {accountActions(account)}
            </AccountRow>
          ))}
        </Paper>
      ))}
      {withoutFarm.length > 0 ? (
        <Paper variant="outlined" sx={{ p: { xs: 1.5, md: 2 } }}>
          <Typography variant="h6" component="h3" sx={{ mb: 1 }}>{t("users.withoutFarm")}</Typography>
          {withoutFarm.map((account) => (
            <AccountRow key={account.id} account={account} inactive={false} badge={null}>
              <Button size="small" variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => onEdit(account)} sx={{ minHeight: 44 }}>{t("users.editUser")}</Button>
              {accountActions(account)}
            </AccountRow>
          ))}
        </Paper>
      ) : null}
    </Stack>
  );
}

function AccountRow({ account, inactive, badge, children }: { account: ListedUser; inactive: boolean; badge: ReactNode; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Stack direction={{ xs: "column", md: "row" }} justifyContent="space-between" spacing={1} sx={{ py: 1.25, borderTop: 1, borderColor: "divider", opacity: inactive ? 0.75 : 1 }}>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
          <Typography fontWeight={700}>{account.full_name}</Typography>
          {badge}
          {inactive ? <Chip size="small" color="warning" label={t("users.removedFromFarm")} /> : null}
          {account.is_active ? null : <Chip size="small" color="warning" variant="outlined" label={t("users.accountDisabled")} />}
        </Stack>
        <Typography variant="body2" color="text.secondary">{account.email}{account.phone ? ` · ${account.phone}` : ""}</Typography>
      </Box>
      <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">{children}</Stack>
    </Stack>
  );
}
