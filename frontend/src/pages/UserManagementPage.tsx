import AgricultureIcon from "@mui/icons-material/Agriculture";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import GroupAddIcon from "@mui/icons-material/GroupAdd";
import LockResetIcon from "@mui/icons-material/LockReset";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
import PersonOffOutlinedIcon from "@mui/icons-material/PersonOffOutlined";
import HowToRegOutlinedIcon from "@mui/icons-material/HowToRegOutlined";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  Container,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import axios from "axios";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  assignFarmMember,
  changeFarmMemberPassword,
  createFarmEmployee,
  getFarmMembers,
  removeFarmMember,
  setFarmMemberStatus,
  updateFarmMember,
} from "../api/farmApi";
import { getFarms } from "../api/operationsApi";
import { changeUserPassword, createUser, deleteUser, getUsers, updateUser } from "../api/usersApi";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EditAccountDialog } from "../features/users/EditAccountDialog";
import { InvitationsPanel } from "../features/users/InvitationsPanel";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";
import type { User } from "../types/auth";
import type { FarmMember, FarmMemberRole } from "../types/operations";

type ManagedFarmRole = "FARM_MANAGER" | "FARM_WORKER";

const userRoles = ["FARM_OWNER", "FARM_MANAGER", "FARM_WORKER", "VETERINARIAN"];

function isAdministrator(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return Boolean(
    user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"),
  );
}

export function UserManagementPage() {
  const { t } = useTranslation();
  const { enumLabel } = useFormatters();
  const prettyRole = (role: string) => enumLabel("role", role);
  const currentUser = useAuthStore((state) => state.user);
  const administrator = isAdministrator(currentUser);
  const canManageFarmUsers = Boolean(
    currentUser?.roles.some(
      (role) => role.name === "FARM_MANAGER" || role.name === "FARM_OWNER",
    ),
  );
  const queryClient = useQueryClient();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [accountRole, setAccountRole] = useState("FARM_WORKER");
  const [managerFarmId, setManagerFarmId] = useState("");
  const [managedCreateRole, setManagedCreateRole] =
    useState<ManagedFarmRole>("FARM_WORKER");
  const [editMemberId, setEditMemberId] = useState("");
  const [editFullName, setEditFullName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<ManagedFarmRole>("FARM_WORKER");
  const [managedPasswordUserId, setManagedPasswordUserId] = useState("");
  const [managedNewPassword, setManagedNewPassword] = useState("");

  const [userId, setUserId] = useState("");
  const [farmId, setFarmId] = useState("");
  const [farmRole, setFarmRole] = useState<FarmMemberRole>("FARM_WORKER");
  const [passwordUserId, setPasswordUserId] = useState("");
  const [newPassword, setNewPassword] = useState("");
  // Actions that ask for a confirmation first (application dialog, not window.confirm).
  const [memberAction, setMemberAction] = useState<{ member: FarmMember; action: "remove" | "deactivate" } | null>(null);
  const [accountAction, setAccountAction] = useState<{ account: User; action: "delete" | "deactivate" } | null>(null);
  const [editingAccount, setEditingAccount] = useState<User | null>(null);

  const usersQuery = useQuery({
    queryKey: ["users"],
    queryFn: getUsers,
    enabled: administrator,
  });
  const farmsQuery = useQuery({
    queryKey: ["operations", "farms"],
    queryFn: getFarms,
    enabled: administrator || canManageFarmUsers,
  });
  const membersQuery = useQuery({
    queryKey: ["farm-members", managerFarmId],
    queryFn: () => getFarmMembers(managerFarmId),
    enabled: !administrator && canManageFarmUsers && Boolean(managerFarmId),
  });

  useEffect(() => {
    if (!administrator && !managerFarmId && farmsQuery.data?.length) {
      setManagerFarmId(farmsQuery.data[0].id);
    }
  }, [administrator, farmsQuery.data, managerFarmId]);

  useEffect(() => {
    setEditMemberId("");
    setManagedPasswordUserId("");
  }, [managerFarmId]);

  const currentMembership = membersQuery.data?.find(
    (member) => member.user_id === currentUser?.id,
  );
  const isFarmOwner = currentMembership?.role_name === "FARM_OWNER";
  const managedMembers = useMemo(
    () =>
      (membersQuery.data ?? []).filter((member) =>
        isFarmOwner
          ? ["FARM_MANAGER", "FARM_WORKER", "VETERINARIAN", "READ_ONLY"].includes(member.role_name)
          : member.role_name === "FARM_WORKER",
      ),
    [isFarmOwner, membersQuery.data],
  );
  const passwordTargets = useMemo(() => {
    // Only the farm's own staff: a veterinarian's account is managed by the veterinarian.
    const targets = managedMembers.filter((member) => ["FARM_MANAGER", "FARM_WORKER"].includes(member.role_name));
    if (
      currentMembership &&
      !targets.some((member) => member.user_id === currentMembership.user_id)
    ) {
      targets.unshift(currentMembership);
    }
    return targets;
  }, [currentMembership, managedMembers]);

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["users"] }),
      queryClient.invalidateQueries({ queryKey: ["farm-members"] }),
      queryClient.invalidateQueries({ queryKey: ["operations", "farms"] }),
    ]);

  const createMutation = useMutation({
    mutationFn: createUser,
    onSuccess: () => {
      setFullName("");
      setEmail("");
      setTemporaryPassword("");
      void refresh();
    },
  });
  const createFarmUserMutation = useMutation({
    mutationFn: () =>
      createFarmEmployee(managerFarmId, {
        full_name: fullName.trim(),
        email: email.trim(),
        password: temporaryPassword,
        role_name: isFarmOwner ? managedCreateRole : "FARM_WORKER",
      }),
    onSuccess: () => {
      setFullName("");
      setEmail("");
      setTemporaryPassword("");
      setManagedCreateRole("FARM_WORKER");
      void refresh();
    },
  });
  const updateMemberMutation = useMutation({
    mutationFn: () =>
      updateFarmMember(managerFarmId, editMemberId, {
        full_name: editFullName.trim(),
        email: editEmail.trim(),
        role_name: editRole,
      }),
    onSuccess: () => {
      setEditMemberId("");
      void refresh();
    },
  });
  const managedPasswordMutation = useMutation({
    mutationFn: () =>
      changeFarmMemberPassword(
        managerFarmId,
        managedPasswordUserId,
        managedNewPassword,
      ),
    onSuccess: () => setManagedNewPassword(""),
  });
  const removeMemberMutation = useMutation({
    mutationFn: (memberId: string) => removeFarmMember(managerFarmId, memberId),
    onSuccess: () => {
      setEditMemberId("");
      setManagedPasswordUserId("");
      setMemberAction(null);
      void refresh();
    },
    onError: () => setMemberAction(null),
  });
  const memberStatusMutation = useMutation({
    mutationFn: ({ memberId, active }: { memberId: string; active: boolean }) =>
      setFarmMemberStatus(managerFarmId, memberId, active),
    onSuccess: () => {
      setMemberAction(null);
      void refresh();
    },
    onError: () => setMemberAction(null),
  });
  const accountStatusMutation = useMutation({
    mutationFn: ({ accountId, active }: { accountId: string; active: boolean }) =>
      updateUser(accountId, { is_active: active }),
    onSuccess: () => {
      setAccountAction(null);
      void refresh();
    },
    onError: () => setAccountAction(null),
  });

  const assignMutation = useMutation({
    mutationFn: () =>
      assignFarmMember(farmId, { user_id: userId, role_name: farmRole }),
    onSuccess: () => {
      setUserId("");
      void refresh();
    },
  });
  const passwordMutation = useMutation({
    mutationFn: () => changeUserPassword(passwordUserId, newPassword),
    onSuccess: () => setNewPassword(""),
  });
  const deleteMutation = useMutation({
    mutationFn: deleteUser,
    onSuccess: () => {
      if (passwordUserId) setPasswordUserId("");
      setAccountAction(null);
      void refresh();
    },
    onError: () => setAccountAction(null),
  });
  const deleteBlockedByHistory =
    axios.isAxiosError(deleteMutation.error) && deleteMutation.error.response?.status === 409;

  if (!administrator && !canManageFarmUsers) {
    return (
      <Container sx={{ py: 8 }}>
        <Alert severity="error">{t("users.noPermission")}</Alert>
      </Container>
    );
  }

  if (!administrator) {
    const selectedEditMember = managedMembers.find(
      (member) => member.user_id === editMemberId,
    );

    return (
      <Container maxWidth="lg" sx={{ py: 4 }}>
        <Stack spacing={3}>
          <Box>
            <Typography variant="h4">{t("users.title")}</Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              {t("users.managerSubtitle")}
            </Typography>
          </Box>

          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <FormControl fullWidth>
              <InputLabel id="managed-farm">{t("common.farm")}</InputLabel>
              <Select
                labelId="managed-farm"
                label={t("common.farm")}
                value={managerFarmId}
                onChange={(event) => setManagerFarmId(event.target.value)}
              >
                {(farmsQuery.data ?? []).map((farm) => (
                  <MenuItem key={farm.id} value={farm.id}>
                    {farm.name}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          </Paper>

          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <PersonAddIcon color="primary" />
                <Typography variant="h6">{t("users.createUser")}</Typography>
              </Stack>
              <Stack
                component="form"
                direction={{ xs: "column", lg: "row" }}
                spacing={1.5}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!managerFarmId || temporaryPassword.length < 8) return;
                  createFarmUserMutation.mutate();
                }}
              >
                <TextField
                  label={t("common.fullName")}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                  fullWidth
                  autoComplete="off"
                />
                <TextField
                  label={t("common.email")}
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  fullWidth
                  autoComplete="off"
                />
                <TextField
                  label={t("users.temporaryPassword")}
                  type="password"
                  value={temporaryPassword}
                  onChange={(event) => setTemporaryPassword(event.target.value)}
                  inputProps={{ minLength: 8 }}
                  required
                  fullWidth
                  autoComplete="new-password"
                />
                {isFarmOwner ? (
                  <FormControl fullWidth>
                    <InputLabel id="managed-create-role">{t("common.role")}</InputLabel>
                    <Select
                      labelId="managed-create-role"
                      label={t("common.role")}
                      value={managedCreateRole}
                      onChange={(event) =>
                        setManagedCreateRole(event.target.value as ManagedFarmRole)
                      }
                    >
                      <MenuItem value="FARM_WORKER">{prettyRole("FARM_WORKER")}</MenuItem>
                      <MenuItem value="FARM_MANAGER">{prettyRole("FARM_MANAGER")}</MenuItem>
                    </Select>
                  </FormControl>
                ) : null}
                <Button
                  type="submit"
                  variant="contained"
                  startIcon={<PersonAddIcon />}
                  disabled={createFarmUserMutation.isPending}
                >
                  {t("users.createUser")}
                </Button>
              </Stack>
              {createFarmUserMutation.isError ? (
                <Alert severity="error">
                  {t("users.createFarmUserError")}
                </Alert>
              ) : null}
            </Stack>
          </Paper>

          {isFarmOwner && managerFarmId ? (
            <InvitationsPanel
              farmId={managerFarmId}
              farmName={(farmsQuery.data ?? []).find((farm) => farm.id === managerFarmId)?.name ?? ""}
            />
          ) : null}

          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack spacing={1.5}>
              <Typography variant="h6">{t("users.farmTeam")}</Typography>
              {membersQuery.isPending ? (
                <Typography color="text.secondary">{t("users.loadingMembers")}</Typography>
              ) : null}
              {membersQuery.isError ? (
                <Alert severity="error">{t("users.membersError")}</Alert>
              ) : null}
              {managedMembers.length === 0 && !membersQuery.isPending ? (
                <Typography color="text.secondary">{t("users.noEmployees")}</Typography>
              ) : null}
              {managedMembers.map((member) => (
                <Stack
                  key={member.user_id}
                  direction={{ xs: "column", sm: "row" }}
                  justifyContent="space-between"
                  alignItems={{ sm: "center" }}
                  spacing={1}
                  sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}
                >
                  <Box>
                    <Typography fontWeight={700}>{member.full_name}</Typography>
                    <Typography variant="body2" color="text.secondary">
                      {member.email}{member.phone ? ` · ${member.phone}` : ""}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                    <Chip
                      label={prettyRole(member.role_name)}
                      size="small"
                      variant="outlined"
                    />
                    {member.active ? null : <Chip label={t("users.inactive")} size="small" color="warning" />}
                    {isFarmOwner && ["FARM_MANAGER", "FARM_WORKER"].includes(member.role_name) ? (
                      <Button
                        size="small"
                        variant="outlined"
                        startIcon={<EditOutlinedIcon />}
                        onClick={() => {
                          setEditMemberId(member.user_id);
                          setEditFullName(member.full_name);
                          setEditEmail(member.email);
                          setEditRole(member.role_name as ManagedFarmRole);
                        }}
                      >
                        {t("users.editUser")}
                      </Button>
                    ) : null}
                    {isFarmOwner ? (
                      member.active ? (
                        <Button size="small" variant="outlined" startIcon={<PersonOffOutlinedIcon />} onClick={() => setMemberAction({ member, action: "deactivate" })}>
                          {t("users.deactivate")}
                        </Button>
                      ) : (
                        <Button size="small" variant="outlined" startIcon={<HowToRegOutlinedIcon />} disabled={memberStatusMutation.isPending} onClick={() => memberStatusMutation.mutate({ memberId: member.user_id, active: true })}>
                          {t("users.reactivate")}
                        </Button>
                      )
                    ) : null}
                    {isFarmOwner ? (
                      <Button size="small" color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} onClick={() => setMemberAction({ member, action: "remove" })}>
                        {t("users.removeUser")}
                      </Button>
                    ) : null}
                  </Stack>
                </Stack>
              ))}
              {memberStatusMutation.isError || removeMemberMutation.isError ? (
                <Alert severity="error">{t("users.removeError")}</Alert>
              ) : null}
            </Stack>
          </Paper>

          {isFarmOwner && selectedEditMember ? (
            <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
              <Stack spacing={2}>
                <Typography variant="h6">{t("users.updateUser")}</Typography>
                <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
                  <TextField
                    label={t("common.fullName")}
                    value={editFullName}
                    onChange={(event) => setEditFullName(event.target.value)}
                    required
                    fullWidth
                  />
                  <TextField
                    label={t("common.email")}
                    type="email"
                    value={editEmail}
                    onChange={(event) => setEditEmail(event.target.value)}
                    required
                    fullWidth
                  />
                  <FormControl fullWidth>
                    <InputLabel id="managed-edit-role">{t("common.role")}</InputLabel>
                    <Select
                      labelId="managed-edit-role"
                      label={t("common.role")}
                      value={editRole}
                      onChange={(event) =>
                        setEditRole(event.target.value as ManagedFarmRole)
                      }
                    >
                      <MenuItem value="FARM_WORKER">{prettyRole("FARM_WORKER")}</MenuItem>
                      <MenuItem value="FARM_MANAGER">{prettyRole("FARM_MANAGER")}</MenuItem>
                    </Select>
                  </FormControl>
                  <Button
                    variant="contained"
                    disabled={
                      !editFullName.trim() ||
                      !editEmail.trim() ||
                      updateMemberMutation.isPending
                    }
                    onClick={() => updateMemberMutation.mutate()}
                  >
                    {t("users.saveChanges")}
                  </Button>
                </Stack>
                {updateMemberMutation.isError ? (
                  <Alert severity="error">{t("users.updateError")}</Alert>
                ) : null}
              </Stack>
            </Paper>
          ) : null}

          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <LockResetIcon color="primary" />
                <Typography variant="h6">{t("users.changePassword")}</Typography>
              </Stack>
              <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
                <FormControl fullWidth>
                  <InputLabel id="managed-password-user">{t("common.user")}</InputLabel>
                  <Select
                    labelId="managed-password-user"
                    label={t("common.user")}
                    value={managedPasswordUserId}
                    onChange={(event) => setManagedPasswordUserId(event.target.value)}
                  >
                    {passwordTargets.map((member) => (
                      <MenuItem key={member.user_id} value={member.user_id}>
                        {member.user_id === currentUser?.id
                          ? t("users.me", { name: member.full_name })
                          : t("users.withRole", { name: member.full_name, role: prettyRole(member.role_name) })}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  label={t("users.newPassword")}
                  type="password"
                  value={managedNewPassword}
                  onChange={(event) => setManagedNewPassword(event.target.value)}
                  inputProps={{ minLength: 8 }}
                  fullWidth
                  autoComplete="new-password"
                />
                <Button
                  variant="contained"
                  startIcon={<LockResetIcon />}
                  disabled={
                    !managedPasswordUserId ||
                    managedNewPassword.length < 8 ||
                    managedPasswordMutation.isPending
                  }
                  onClick={() => managedPasswordMutation.mutate()}
                >
                  {t("users.changePassword")}
                </Button>
              </Stack>
              {managedPasswordMutation.isSuccess ? (
                <Alert severity="success">{t("users.passwordChanged")}</Alert>
              ) : null}
              {managedPasswordMutation.isError ? (
                <Alert severity="error">{t("users.passwordError")}</Alert>
              ) : null}
            </Stack>
          </Paper>
        </Stack>
        <ConfirmDialog
          open={memberAction !== null}
          title={memberAction?.action === "remove" ? t("users.removeTitle") : t("users.deactivateTitle")}
          message={
            memberAction?.action === "remove"
              ? t("users.confirmRemove", { name: memberAction.member.full_name })
              : t("users.confirmDeactivateMember", { name: memberAction?.member.full_name ?? "" })
          }
          confirmLabel={memberAction?.action === "remove" ? t("users.removeUser") : t("users.deactivate")}
          cancelLabel={t("documents.cancel")}
          destructive
          pending={removeMemberMutation.isPending || memberStatusMutation.isPending}
          onConfirm={() => {
            if (!memberAction) return;
            if (memberAction.action === "remove") removeMemberMutation.mutate(memberAction.member.user_id);
            else memberStatusMutation.mutate({ memberId: memberAction.member.user_id, active: false });
          }}
          onClose={() => setMemberAction(null)}
        />
      </Container>
    );
  }

  const assignableUsers = (usersQuery.data ?? []).filter(
    (user) =>
      !user.is_superuser &&
      !user.roles.some((role) => role.name === "SYSTEM_ADMIN"),
  );

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box>
          <Typography variant="h4">{t("users.title")}</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t("users.adminSubtitle")}
          </Typography>
        </Box>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <PersonAddIcon color="primary" />
              <Typography variant="h6">{t("users.createAccount")}</Typography>
            </Stack>
            <Stack
              component="form"
              direction={{ xs: "column", lg: "row" }}
              spacing={1.5}
              onSubmit={(event) => {
                event.preventDefault();
                if (temporaryPassword.length < 8) return;
                createMutation.mutate({
                  full_name: fullName.trim(),
                  email: email.trim(),
                  password: temporaryPassword,
                  role_names: [accountRole],
                });
              }}
            >
              <TextField label={t("common.fullName")} value={fullName} onChange={(event) => setFullName(event.target.value)} required fullWidth autoComplete="off" />
              <TextField label={t("common.email")} type="email" value={email} onChange={(event) => setEmail(event.target.value)} required fullWidth autoComplete="off" />
              <TextField label={t("users.temporaryPassword")} type="password" value={temporaryPassword} onChange={(event) => setTemporaryPassword(event.target.value)} inputProps={{ minLength: 8 }} required fullWidth autoComplete="new-password" />
              <FormControl fullWidth>
                <InputLabel id="account-role">{t("users.accountRole")}</InputLabel>
                <Select labelId="account-role" label={t("users.accountRole")} value={accountRole} onChange={(event) => setAccountRole(event.target.value)}>
                  {userRoles.map((role) => <MenuItem key={role} value={role}>{prettyRole(role)}</MenuItem>)}
                </Select>
              </FormControl>
              <Button type="submit" variant="contained" startIcon={<PersonAddIcon />} disabled={createMutation.isPending}>{t("users.createUser")}</Button>
            </Stack>
            {createMutation.isError ? <Alert severity="error">{t("users.createAccountError")}</Alert> : null}
          </Stack>
        </Paper>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <GroupAddIcon color="primary" />
              <Typography variant="h6">{t("users.assignTitle")}</Typography>
            </Stack>
            <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
              <FormControl fullWidth>
                <InputLabel id="assign-user">{t("common.user")}</InputLabel>
                <Select labelId="assign-user" label={t("common.user")} value={userId} onChange={(event) => setUserId(event.target.value)}>
                  {assignableUsers.map((user) => <MenuItem key={user.id} value={user.id}>{user.full_name} ({user.email})</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel id="assign-farm">{t("common.farm")}</InputLabel>
                <Select labelId="assign-farm" label={t("common.farm")} value={farmId} onChange={(event) => setFarmId(event.target.value)}>
                  {(farmsQuery.data ?? []).map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel id="assign-role">{t("users.farmRole")}</InputLabel>
                <Select labelId="assign-role" label={t("users.farmRole")} value={farmRole} onChange={(event) => setFarmRole(event.target.value as FarmMemberRole)}>
                  {userRoles.map((role) => <MenuItem key={role} value={role}>{prettyRole(role)}</MenuItem>)}
                </Select>
              </FormControl>
              <Button variant="contained" startIcon={<GroupAddIcon />} disabled={!userId || !farmId || assignMutation.isPending} onClick={() => assignMutation.mutate()}>{t("users.assign")}</Button>
            </Stack>
            {assignMutation.isError ? <Alert severity="error">{t("users.assignError")}</Alert> : null}
          </Stack>
        </Paper>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <LockResetIcon color="primary" />
              <Typography variant="h6">{t("users.accountActions")}</Typography>
            </Stack>
            <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
              <FormControl fullWidth>
                <InputLabel id="password-user">{t("common.user")}</InputLabel>
                <Select labelId="password-user" label={t("common.user")} value={passwordUserId} onChange={(event) => setPasswordUserId(event.target.value)}>
                  {assignableUsers.map((user) => <MenuItem key={user.id} value={user.id}>{user.full_name} ({user.email})</MenuItem>)}
                </Select>
              </FormControl>
              <TextField label={t("users.newPassword")} type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} inputProps={{ minLength: 8 }} fullWidth autoComplete="new-password" />
              <Button variant="outlined" startIcon={<LockResetIcon />} disabled={!passwordUserId || newPassword.length < 8 || passwordMutation.isPending} onClick={() => passwordMutation.mutate()}>{t("users.changePassword")}</Button>
            </Stack>
            {passwordMutation.isError ? <Alert severity="error">{t("users.passwordError")}</Alert> : null}
            {passwordMutation.isSuccess ? <Alert severity="success">{t("users.passwordChanged")}</Alert> : null}
          </Stack>
        </Paper>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Typography variant="h6">{t("users.accounts")}</Typography>
          <Stack spacing={1} sx={{ mt: 2 }}>
            {usersQuery.isError ? <Alert severity="error">{t("users.accountsError")}</Alert> : null}
            {deleteMutation.isError ? <Alert severity="error">{deleteBlockedByHistory ? t("users.deleteHasHistory") : t("users.deleteError")}</Alert> : null}
            {accountStatusMutation.isError ? <Alert severity="error">{t("users.updateError")}</Alert> : null}
            {assignableUsers.map((user) => (
              <Stack key={user.id} direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1} sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}>
                <Box>
                  <Typography fontWeight={700}>{user.full_name}</Typography>
                  <Typography variant="body2" color="text.secondary">{user.email}{user.phone ? ` · ${user.phone}` : ""}</Typography>
                  <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" sx={{ mt: 0.75 }}>
                    {user.is_active ? null : <Chip label={t("users.inactive")} size="small" color="warning" />}
                    {user.roles.map((role) => <Chip key={role.id} label={prettyRole(role.name)} size="small" variant="outlined" />)}
                  </Stack>
                  {/* The farm each account works on, and its role there. */}
                  <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" alignItems="center" sx={{ mt: 0.75 }}>
                    <AgricultureIcon fontSize="small" color="action" aria-hidden />
                    {"farms" in user && user.farms.length > 0 ? (
                      user.farms.map((link) => (
                        <Chip
                          key={link.farm_id}
                          size="small"
                          color={link.active ? "primary" : "warning"}
                          variant={link.active ? "filled" : "outlined"}
                          label={`${link.farm_name} · ${prettyRole(link.role_name)}${link.active ? "" : ` · ${t("users.inactive")}`}`}
                        />
                      ))
                    ) : (
                      <Typography variant="body2" color="text.secondary">{t("users.noFarm")}</Typography>
                    )}
                  </Stack>
                </Box>
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
                  <Button size="small" variant="outlined" startIcon={<EditOutlinedIcon />} onClick={() => setEditingAccount(user)}>{t("users.editUser")}</Button>
                  {user.is_active ? (
                    <Button size="small" variant="outlined" startIcon={<PersonOffOutlinedIcon />} disabled={user.id === currentUser?.id} onClick={() => setAccountAction({ account: user, action: "deactivate" })}>{t("users.deactivate")}</Button>
                  ) : (
                    <Button size="small" variant="outlined" startIcon={<HowToRegOutlinedIcon />} disabled={accountStatusMutation.isPending} onClick={() => accountStatusMutation.mutate({ accountId: user.id, active: true })}>{t("users.reactivate")}</Button>
                  )}
                  <Button size="small" color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} disabled={user.id === currentUser?.id} onClick={() => setAccountAction({ account: user, action: "delete" })}>{t("users.deleteUser")}</Button>
                </Stack>
              </Stack>
            ))}
          </Stack>
        </Paper>
      </Stack>
      {editingAccount ? <EditAccountDialog account={editingAccount} onClose={() => setEditingAccount(null)} /> : null}
      <ConfirmDialog
        open={accountAction !== null}
        title={accountAction?.action === "delete" ? t("users.deleteTitle") : t("users.deactivateTitle")}
        message={
          accountAction?.action === "delete"
            ? t("users.confirmDelete", { name: accountAction.account.full_name })
            : t("users.confirmDeactivateAccount", { name: accountAction?.account.full_name ?? "" })
        }
        confirmLabel={accountAction?.action === "delete" ? t("users.deleteUser") : t("users.deactivate")}
        cancelLabel={t("documents.cancel")}
        destructive
        pending={deleteMutation.isPending || accountStatusMutation.isPending}
        onConfirm={() => {
          if (!accountAction) return;
          if (accountAction.action === "delete") deleteMutation.mutate(accountAction.account.id);
          else accountStatusMutation.mutate({ accountId: accountAction.account.id, active: false });
        }}
        onClose={() => setAccountAction(null)}
      />
    </Container>
  );
}
