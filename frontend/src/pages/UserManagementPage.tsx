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
import { useAuthStore } from "../store/authStore";
import type { FarmMemberRole } from "../types/operations";

type ManagedFarmRole = "FARM_MANAGER" | "FARM_WORKER";

const userRoles = [
  { value: "FARM_OWNER", label: "Owner" },
  { value: "FARM_MANAGER", label: "Manager" },
  { value: "FARM_WORKER", label: "Employee" },
  { value: "VETERINARIAN", label: "Veterinarian" },
];

function isAdministrator(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return Boolean(
    user?.is_superuser || user?.roles.some((role) => role.name === "SYSTEM_ADMIN"),
  );
}

function prettyRole(role: string) {
  return role === "FARM_WORKER"
    ? "Employee"
    : role.replace("FARM_", "").replace(/_/g, " ");
}

export function UserManagementPage() {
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
        <Alert severity="error">You do not have permission to manage users.</Alert>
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
            <Typography variant="h4">User management</Typography>
            <Typography color="text.secondary" sx={{ mt: 1 }}>
              View your farm team and manage the accounts allowed by your role.
            </Typography>
          </Box>

          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <FormControl fullWidth>
              <InputLabel id="managed-farm">Farm</InputLabel>
              <Select
                labelId="managed-farm"
                label="Farm"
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
                <Typography variant="h6">Create user</Typography>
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
                  label="Full name"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  required
                  fullWidth
                  autoComplete="off"
                />
                <TextField
                  label="Email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  fullWidth
                  autoComplete="off"
                />
                <TextField
                  label="Temporary password"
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
                    <InputLabel id="managed-create-role">Role</InputLabel>
                    <Select
                      labelId="managed-create-role"
                      label="Role"
                      value={managedCreateRole}
                      onChange={(event) =>
                        setManagedCreateRole(event.target.value as ManagedFarmRole)
                      }
                    >
                      <MenuItem value="FARM_WORKER">Employee</MenuItem>
                      <MenuItem value="FARM_MANAGER">Manager</MenuItem>
                    </Select>
                  </FormControl>
                ) : null}
                <Button
                  type="submit"
                  variant="contained"
                  startIcon={<PersonAddIcon />}
                  disabled={createFarmUserMutation.isPending}
                >
                  Create user
                </Button>
              </Stack>
              {createFarmUserMutation.isError ? (
                <Alert severity="error">
                  The user could not be created. Check the email and your farm access.
                </Alert>
              ) : null}
            </Stack>
          </Paper>

          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack spacing={1.5}>
              <Typography variant="h6">Farm team</Typography>
              {membersQuery.isPending ? (
                <Typography color="text.secondary">Loading farm users…</Typography>
              ) : null}
              {membersQuery.isError ? (
                <Alert severity="error">Unable to load this farm’s users.</Alert>
              ) : null}
              {managedMembers.length === 0 && !membersQuery.isPending ? (
                <Typography color="text.secondary">No employees have been added yet.</Typography>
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
                        Edit user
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
                <Typography variant="h6">Update user</Typography>
                <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
                  <TextField
                    label="Full name"
                    value={editFullName}
                    onChange={(event) => setEditFullName(event.target.value)}
                    required
                    fullWidth
                  />
                  <TextField
                    label="Email"
                    type="email"
                    value={editEmail}
                    onChange={(event) => setEditEmail(event.target.value)}
                    required
                    fullWidth
                  />
                  <FormControl fullWidth>
                    <InputLabel id="managed-edit-role">Role</InputLabel>
                    <Select
                      labelId="managed-edit-role"
                      label="Role"
                      value={editRole}
                      onChange={(event) =>
                        setEditRole(event.target.value as ManagedFarmRole)
                      }
                    >
                      <MenuItem value="FARM_WORKER">Employee</MenuItem>
                      <MenuItem value="FARM_MANAGER">Manager</MenuItem>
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
                    Save changes
                  </Button>
                  <Button
                    color="error"
                    variant="outlined"
                    startIcon={<DeleteOutlineIcon />}
                    disabled={removeMemberMutation.isPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          `Remove ${selectedEditMember.full_name} from this farm?`,
                        )
                      ) {
                        removeMemberMutation.mutate(selectedEditMember.user_id);
                      }
                    }}
                  >
                    Remove user
                  </Button>
                </Stack>
                {updateMemberMutation.isError ? (
                  <Alert severity="error">The user could not be updated.</Alert>
                ) : null}
                {removeMemberMutation.isError ? (
                  <Alert severity="error">The user could not be removed.</Alert>
                ) : null}
              </Stack>
            </Paper>
          ) : null}

          <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <LockResetIcon color="primary" />
                <Typography variant="h6">Change password</Typography>
              </Stack>
              <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
                <FormControl fullWidth>
                  <InputLabel id="managed-password-user">User</InputLabel>
                  <Select
                    labelId="managed-password-user"
                    label="User"
                    value={managedPasswordUserId}
                    onChange={(event) => setManagedPasswordUserId(event.target.value)}
                  >
                    {passwordTargets.map((member) => (
                      <MenuItem key={member.user_id} value={member.user_id}>
                        {member.user_id === currentUser?.id
                          ? `${member.full_name} (me)`
                          : `${member.full_name} (${prettyRole(member.role_name)})`}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  label="New password"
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
                  Change password
                </Button>
              </Stack>
              {managedPasswordMutation.isSuccess ? (
                <Alert severity="success">Password changed.</Alert>
              ) : null}
              {managedPasswordMutation.isError ? (
                <Alert severity="error">The password could not be changed.</Alert>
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
          <Typography variant="h4">User management</Typography>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            Create accounts, assign farm access, change passwords, or remove accounts.
          </Typography>
        </Box>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <PersonAddIcon color="primary" />
              <Typography variant="h6">Create account</Typography>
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
              <TextField label="Full name" value={fullName} onChange={(event) => setFullName(event.target.value)} required fullWidth autoComplete="off" />
              <TextField label="Email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required fullWidth autoComplete="off" />
              <TextField label="Temporary password" type="password" value={temporaryPassword} onChange={(event) => setTemporaryPassword(event.target.value)} inputProps={{ minLength: 8 }} required fullWidth autoComplete="new-password" />
              <FormControl fullWidth>
                <InputLabel id="account-role">Account role</InputLabel>
                <Select labelId="account-role" label="Account role" value={accountRole} onChange={(event) => setAccountRole(event.target.value)}>
                  {userRoles.map((role) => <MenuItem key={role.value} value={role.value}>{role.label}</MenuItem>)}
                </Select>
              </FormControl>
              <Button type="submit" variant="contained" startIcon={<PersonAddIcon />} disabled={createMutation.isPending}>Create user</Button>
            </Stack>
            {createMutation.isError ? <Alert severity="error">The account could not be created. The email may already be in use.</Alert> : null}
          </Stack>
        </Paper>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <GroupAddIcon color="primary" />
              <Typography variant="h6">Assign to a farm</Typography>
            </Stack>
            <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
              <FormControl fullWidth>
                <InputLabel id="assign-user">User</InputLabel>
                <Select labelId="assign-user" label="User" value={userId} onChange={(event) => setUserId(event.target.value)}>
                  {assignableUsers.map((user) => <MenuItem key={user.id} value={user.id}>{user.full_name} ({user.email})</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel id="assign-farm">Farm</InputLabel>
                <Select labelId="assign-farm" label="Farm" value={farmId} onChange={(event) => setFarmId(event.target.value)}>
                  {(farmsQuery.data ?? []).map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel id="assign-role">Farm role</InputLabel>
                <Select labelId="assign-role" label="Farm role" value={farmRole} onChange={(event) => setFarmRole(event.target.value as FarmMemberRole)}>
                  {userRoles.map((role) => <MenuItem key={role.value} value={role.value}>{role.label}</MenuItem>)}
                </Select>
              </FormControl>
              <Button variant="contained" startIcon={<GroupAddIcon />} disabled={!userId || !farmId || assignMutation.isPending} onClick={() => assignMutation.mutate()}>Assign</Button>
            </Stack>
            {assignMutation.isError ? <Alert severity="error">The user could not be assigned to this farm.</Alert> : null}
          </Stack>
        </Paper>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Stack spacing={2}>
            <Stack direction="row" spacing={1} alignItems="center">
              <LockResetIcon color="primary" />
              <Typography variant="h6">Password and account actions</Typography>
            </Stack>
            <Stack direction={{ xs: "column", lg: "row" }} spacing={1.5}>
              <FormControl fullWidth>
                <InputLabel id="password-user">User</InputLabel>
                <Select labelId="password-user" label="User" value={passwordUserId} onChange={(event) => setPasswordUserId(event.target.value)}>
                  {assignableUsers.map((user) => <MenuItem key={user.id} value={user.id}>{user.full_name} ({user.email})</MenuItem>)}
                </Select>
              </FormControl>
              <TextField label="New password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} inputProps={{ minLength: 8 }} fullWidth autoComplete="new-password" />
              <Button variant="outlined" startIcon={<LockResetIcon />} disabled={!passwordUserId || newPassword.length < 8 || passwordMutation.isPending} onClick={() => passwordMutation.mutate()}>Change password</Button>
              <Button color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} disabled={!passwordUserId || deleteMutation.isPending} onClick={() => {
                const account = assignableUsers.find((user) => user.id === passwordUserId);
                if (account && window.confirm(`Delete ${account.full_name}'s account? This cannot be undone.`)) deleteMutation.mutate(account.id);
              }}>Delete user</Button>
            </Stack>
            {passwordMutation.isError ? <Alert severity="error">The password could not be changed.</Alert> : null}
            {passwordMutation.isSuccess ? <Alert severity="success">Password changed.</Alert> : null}
            {deleteMutation.isError ? <Alert severity="error">The account could not be deleted.</Alert> : null}
          </Stack>
        </Paper>
        <Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }}>
          <Typography variant="h6">Accounts</Typography>
          <Stack spacing={1} sx={{ mt: 2 }}>
            {usersQuery.isError ? <Alert severity="error">Unable to load user accounts.</Alert> : null}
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
