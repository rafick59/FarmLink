import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import GroupAddIcon from "@mui/icons-material/GroupAdd";
import LockResetIcon from "@mui/icons-material/LockReset";
import PersonAddIcon from "@mui/icons-material/PersonAdd";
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
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  assignFarmMember,
  changeFarmMemberPassword,
  createFarmEmployee,
  getFarmMembers,
  removeFarmMember,
  updateFarmMember,
} from "../api/farmApi";
import { getFarms } from "../api/operationsApi";
import { changeUserPassword, createUser, deleteUser, getUsers } from "../api/usersApi";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";
import type { FarmMemberRole } from "../types/operations";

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
          ? ["FARM_MANAGER", "FARM_WORKER"].includes(member.role_name)
          : member.role_name === "FARM_WORKER",
      ),
    [isFarmOwner, membersQuery.data],
  );
  const passwordTargets = useMemo(() => {
    const targets = [...managedMembers];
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
      void refresh();
    },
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
      void refresh();
    },
  });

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
                      {member.email}
                    </Typography>
                  </Box>
                  <Stack direction="row" spacing={1} alignItems="center">
                    <Chip
                      label={prettyRole(member.role_name)}
                      size="small"
                      variant="outlined"
                    />
                    {isFarmOwner ? (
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
                  </Stack>
                </Stack>
              ))}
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
                  <Button
                    color="error"
                    variant="outlined"
                    startIcon={<DeleteOutlineIcon />}
                    disabled={removeMemberMutation.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          t("users.confirmRemove", { name: selectedEditMember.full_name }),
                        )
                      ) {
                        removeMemberMutation.mutate(selectedEditMember.user_id);
                      }
                    }}
                  >
                    {t("users.removeUser")}
                  </Button>
                </Stack>
                {updateMemberMutation.isError ? (
                  <Alert severity="error">{t("users.updateError")}</Alert>
                ) : null}
                {removeMemberMutation.isError ? (
                  <Alert severity="error">{t("users.removeError")}</Alert>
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
              <Button color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} disabled={!passwordUserId || deleteMutation.isPending} onClick={() => {
                const account = assignableUsers.find((user) => user.id === passwordUserId);
                if (account && window.confirm(t("users.confirmDelete", { name: account.full_name }))) deleteMutation.mutate(account.id);
              }}>{t("users.deleteUser")}</Button>
            </Stack>
            {passwordMutation.isError ? <Alert severity="error">{t("users.passwordError")}</Alert> : null}
            {passwordMutation.isSuccess ? <Alert severity="success">{t("users.passwordChanged")}</Alert> : null}
            {deleteMutation.isError ? <Alert severity="error">{t("users.deleteError")}</Alert> : null}
          </Stack>
        </Paper>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Typography variant="h6">{t("users.accounts")}</Typography>
          <Stack spacing={1} sx={{ mt: 2 }}>
            {usersQuery.isError ? <Alert severity="error">{t("users.accountsError")}</Alert> : null}
            {assignableUsers.map((user) => (
              <Stack key={user.id} direction={{ xs: "column", sm: "row" }} justifyContent="space-between" spacing={1} sx={{ py: 1.25, borderTop: 1, borderColor: "divider" }}>
                <Box>
                  <Typography fontWeight={700}>{user.full_name}</Typography>
                  <Typography variant="body2" color="text.secondary">{user.email}</Typography>
                </Box>
                <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap">
                  {user.roles.map((role) => <Chip key={role.id} label={prettyRole(role.name)} size="small" variant="outlined" />)}
                </Stack>
              </Stack>
            ))}
          </Stack>
        </Paper>
      </Stack>
    </Container>
  );
}
