import AgricultureIcon from "@mui/icons-material/Agriculture";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import HowToRegOutlinedIcon from "@mui/icons-material/HowToRegOutlined";
import PersonRemoveOutlinedIcon from "@mui/icons-material/PersonRemoveOutlined";
import SearchIcon from "@mui/icons-material/Search";
import TableRowsIcon from "@mui/icons-material/TableRows";
import ViewAgendaOutlinedIcon from "@mui/icons-material/ViewAgendaOutlined";
import {
  Box,
  Button,
  Chip,
  FormControl,
  InputAdornment,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { FarmFilterButtons } from "../../components/FarmFilterButtons";
import { useFormatters } from "../../i18n/format";
import type { ListedUser, UserFarmLink } from "../../types/auth";
import { byRoleThenName, searchable } from "./teamOrder";

type Row = { account: ListedUser; link: UserFarmLink };
const SEARCH_FIELDS = ["all", "name", "email", "phone"] as const;
type SearchField = (typeof SEARCH_FIELDS)[number];
const SORTS = ["role", "name", "email"] as const;
type Sort = (typeof SORTS)[number];
type View = "farms" | "table";

/** The administrator's accounts: the same bar as the herd register (search, search in,
 * sort, view), one button per farm, then one group per farm (an owner or a veterinarian of
 * several farms appears in each) or one table, and the accounts attached to no farm. */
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
  const [field, setField] = useState<SearchField>("all");
  const [sort, setSort] = useState<Sort>("role");
  const [view, setView] = useState<View>("farms");
  const [farmId, setFarmId] = useState("");

  const words = searchable(search).split(/\s+/).filter(Boolean);
  const matches = (account: ListedUser) => {
    const values = {
      name: [account.full_name],
      email: [account.email],
      phone: [account.phone],
      all: [account.full_name, account.email, account.phone, ...account.farms.map((link) => link.farm_name)],
    }[field];
    const text = searchable(values.join(" "));
    return words.every((word) => text.includes(word));
  };
  const order = (rows: Row[]) =>
    sort === "role"
      ? byRoleThenName(rows, (row) => row.link.role_name, (row) => row.account.full_name)
      : [...rows].sort((a, b) => (sort === "name" ? a.account.full_name.localeCompare(b.account.full_name) : a.account.email.localeCompare(b.account.email)));

  const allFarms = new Map<string, string>();
  accounts.forEach((account) => account.farms.forEach((link) => allFarms.set(link.farm_id, link.farm_name)));
  const farmButtons = [...allFarms.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));

  const rows: Row[] = accounts
    .filter(matches)
    .flatMap((account) => account.farms.filter((link) => !farmId || link.farm_id === farmId).map((link) => ({ account, link })));
  const groups = farmButtons
    .filter((farm) => !farmId || farm.id === farmId)
    .map((farm) => ({ ...farm, rows: order(rows.filter((row) => row.link.farm_id === farm.id)) }))
    .filter((farm) => farm.rows.length > 0);
  const withoutFarm = farmId
    ? []
    : accounts.filter((account) => account.farms.length === 0 && matches(account)).sort((a, b) => a.full_name.localeCompare(b.full_name));

  const farmActions = (account: ListedUser, link: UserFarmLink) => (
    <>
      <Button size="small" variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => onEdit(account)} sx={{ minHeight: 44 }}>{t("users.editUser")}</Button>
      {link.active ? (
        <Button size="small" variant="outlined" startIcon={<PersonRemoveOutlinedIcon />} disabled={busy} onClick={() => onFarmAccess(account, link, false)} sx={{ minHeight: 44 }}>{t("users.removeFromFarm")}</Button>
      ) : (
        <Button size="small" variant="outlined" startIcon={<HowToRegOutlinedIcon />} disabled={busy} onClick={() => onFarmAccess(account, link, true)} sx={{ minHeight: 44 }}>{t("users.backOnFarm")}</Button>
      )}
      {accountActions(account)}
    </>
  );

  return (
    <Stack spacing={2}>
      <Stack direction="row" useFlexGap flexWrap="wrap" spacing={1.5} alignItems="center">
        <TextField
          label={t("users.search")}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          type="search"
          sx={{ flex: "2 1 280px" }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }}
        />
        <FormControl sx={{ flex: "1 1 200px" }}>
          <InputLabel id="account-search-field">{t("users.searchIn")}</InputLabel>
          <Select labelId="account-search-field" label={t("users.searchIn")} value={field} onChange={(event) => setField(event.target.value as SearchField)}>
            {SEARCH_FIELDS.map((option) => <MenuItem key={option} value={option}>{t(`users.fields.${option}`)}</MenuItem>)}
          </Select>
        </FormControl>
        <FormControl sx={{ flex: "1 1 200px" }}>
          <InputLabel id="account-sort">{t("users.sort")}</InputLabel>
          <Select labelId="account-sort" label={t("users.sort")} value={sort} onChange={(event) => setSort(event.target.value as Sort)}>
            {SORTS.map((option) => <MenuItem key={option} value={option}>{t(`users.sortBy.${option}`)}</MenuItem>)}
          </Select>
        </FormControl>
        <ToggleButtonGroup exclusive value={view} onChange={(_, next: View | null) => next && setView(next)} aria-label={t("users.view")}>
          <Tooltip title={t("users.views.farms")}>
            <ToggleButton value="farms" aria-label={t("users.views.farms")} sx={{ minWidth: 48, minHeight: 48 }}><ViewAgendaOutlinedIcon /></ToggleButton>
          </Tooltip>
          <Tooltip title={t("users.views.table")}>
            <ToggleButton value="table" aria-label={t("users.views.table")} sx={{ minWidth: 48, minHeight: 48 }}><TableRowsIcon /></ToggleButton>
          </Tooltip>
        </ToggleButtonGroup>
      </Stack>
      <FarmFilterButtons farms={farmButtons} value={farmId} onChange={setFarmId} />
      <Typography variant="body2" color="text.secondary" aria-live="polite">
        {t("users.results", { count: new Set([...rows.map((row) => row.account.id), ...withoutFarm.map((account) => account.id)]).size })}
      </Typography>
      {groups.length === 0 && withoutFarm.length === 0 ? <Typography color="text.secondary">{t("users.noMatch")}</Typography> : null}

      {view === "farms" ? groups.map((farm) => (
        <Paper key={farm.id} variant="outlined" sx={{ p: { xs: 1.5, md: 2 } }}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
            <AgricultureIcon color="primary" />
            <Typography variant="h6" component="h3">{farm.name}</Typography>
            <Typography color="text.secondary">{t("users.memberCount", { count: farm.rows.length })}</Typography>
          </Stack>
          {farm.rows.map(({ account, link }) => (
            <AccountRow key={`${farm.id}-${account.id}`} account={account} inactive={!link.active} badge={<Chip size="small" variant="outlined" label={enumLabel("role", link.role_name)} />}>
              {farmActions(account, link)}
            </AccountRow>
          ))}
        </Paper>
      )) : null}

      {view === "table" && groups.length > 0 ? (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small" aria-label={t("users.accounts")}>
            <TableHead>
              <TableRow>
                <TableCell>{t("common.fullName")}</TableCell>
                <TableCell>{t("common.email")}</TableCell>
                <TableCell>{t("profile.phone")}</TableCell>
                <TableCell>{t("common.farm")}</TableCell>
                <TableCell>{t("common.role")}</TableCell>
                <TableCell>{t("users.state")}</TableCell>
                <TableCell>{t("users.actions")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {groups.flatMap((farm) => farm.rows).map(({ account, link }) => (
                <TableRow key={`${link.farm_id}-${account.id}`} sx={{ opacity: link.active ? 1 : 0.75 }}>
                  <TableCell sx={{ fontWeight: 700 }}>{account.full_name}</TableCell>
                  <TableCell>{account.email}</TableCell>
                  <TableCell>{account.phone ?? "—"}</TableCell>
                  <TableCell>{link.farm_name}</TableCell>
                  <TableCell>{enumLabel("role", link.role_name)}</TableCell>
                  <TableCell>{!link.active ? t("users.removedFromFarm") : !account.is_active ? t("users.accountDisabled") : t("users.activeState")}</TableCell>
                  <TableCell><Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">{farmActions(account, link)}</Stack></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : null}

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
