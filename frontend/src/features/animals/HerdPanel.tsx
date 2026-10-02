import AddIcon from "@mui/icons-material/Add";
import ChildFriendlyIcon from "@mui/icons-material/ChildFriendly";
import LinkIcon from "@mui/icons-material/Link";
import { isAxiosError } from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, Collapse, FormControl, Grid, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { getFarm } from "../../api/farmApi";
import { createAnimal, createEsp32Device, getAnimals, getAnimalsWithAncestors } from "../../api/livestockApi";
import { getFarms } from "../../api/operationsApi";
import { BreedField } from "./BreedField";
import { ParentPicker } from "./ParentPicker";
import { parentDraftComplete, parentPayload, unknownParent, type ParentDraft } from "./parentDraft";
import { translateApiError } from "../../i18n/backendText";
import { LEFT_HERD_STATUSES } from "./herdStatus";
import { AnimalList } from "./AnimalList";
import { useFormatters } from "../../i18n/format";
import { SPECIES, type Animal, type Sex, type Species } from "../../types/livestock";
import { FarmFilterButtons } from "../../components/FarmFilterButtons";
import { useAuthStore } from "../../store/authStore";

function canManageAnimals(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return Boolean(user?.is_superuser || user?.roles.some((role) => ["SYSTEM_ADMIN", "FARM_OWNER", "FARM_MANAGER"].includes(role.name)));
}

/** The herd inside the Registres screen: add or equip an animal, then find it in the list. */
export function HerdPanel() {
  const { t } = useTranslation();
  const { enumLabel, todayIsoDate } = useFormatters();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const canManage = canManageAnimals(user);
  // The screen opens on the herd list; each form unfolds only when asked for.
  const [openForm, setOpenForm] = useState<"add" | "attach" | null>(null);
  const toggleForm = (form: "add" | "attach") => setOpenForm((current) => (current === form ? null : form));
  const revealForm = (node: HTMLElement) => {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // « nearest »: never slide the form under the fixed header, and don't move if already visible.
    node.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "nearest" });
  };
  const animals = useQuery({ queryKey: ["animals"], queryFn: getAnimals });
  const [herdFilter, setHerdFilter] = useState<"herd" | "left" | "all">("herd");
  const inHerd = (animal: Animal) => !LEFT_HERD_STATUSES.includes(animal.status);
  // The register of one farm, or of all the farms this account sees (one button per farm).
  const [listFarmId, setListFarmId] = useState("");
  const shownAnimals = (animals.data ?? []).filter((animal) =>
    (!listFarmId || animal.farm_id === listFarmId) &&
    (herdFilter === "all" ? true : herdFilter === "herd" ? inHerd(animal) : !inHerd(animal)),
  );
  const visibleFarms = useQuery({ queryKey: ["operations", "farms"], queryFn: getFarms });
  const farms = useQuery({ queryKey: ["operations", "farms"], queryFn: getFarms, enabled: canManage });
  const [farmId, setFarmId] = useState("");
  const [earTag, setEarTag] = useState("");
  const [name, setName] = useState("");
  const [species, setSpecies] = useState<Species>("COW");
  const [sex, setSex] = useState<Sex | "">("");
  const [breed, setBreed] = useState("");
  const [mother, setMother] = useState<ParentDraft>(unknownParent);
  const [father, setFather] = useState<ParentDraft>(unknownParent);
  const [birthDate, setBirthDate] = useState("");
  const [weight, setWeight] = useState("");
  const [deviceIdentifier, setDeviceIdentifier] = useState("");
  const [deviceSerialNumber, setDeviceSerialNumber] = useState("");
  const [deviceModel, setDeviceModel] = useState("");
  const [deviceFirmware, setDeviceFirmware] = useState("");
  const [deviceMacAddress, setDeviceMacAddress] = useState("");
  const [repairAnimalId, setRepairAnimalId] = useState("");
  const [repairDeviceIdentifier, setRepairDeviceIdentifier] = useState("");
  const [repairSerialNumber, setRepairSerialNumber] = useState("");
  const [repairDeviceModel, setRepairDeviceModel] = useState("");
  const [repairFirmware, setRepairFirmware] = useState("");
  const [repairMacAddress, setRepairMacAddress] = useState("");
  const selectedFarm = useQuery({ queryKey: ["farm", farmId], queryFn: () => getFarm(farmId), enabled: canManage && Boolean(farmId) });
  const canCreateForSelectedFarm = Boolean(selectedFarm.data?.capabilities.can_manage_animals);
  const knownAnimals = useQuery({ queryKey: ["animals", "with-ancestors"], queryFn: getAnimalsWithAncestors, enabled: canManage });
  const parentCandidates = (knownAnimals.data ?? []).filter((animal) => animal.farm_id === farmId);
  const resetLineage = () => { setMother(unknownParent); setFather(unknownParent); };
  const createMutation = useMutation({
    mutationFn: () => createAnimal({
      farm_id: farmId,
      ear_tag: earTag.trim(),
      name: name.trim() || undefined,
      species,
      sex: sex as Sex,
      breed: breed.trim(),
      birth_date: birthDate,
      weight: Number(weight),
      mother: parentPayload(mother),
      father: parentPayload(father),
      esp32: {
        device_identifier: deviceIdentifier.trim(),
        serial_number: deviceSerialNumber.trim(),
        device_model: deviceModel.trim(),
        firmware_version: deviceFirmware.trim(),
        mac_address: deviceMacAddress.trim() || undefined,
      },
    }),
    onSuccess: () => {
      setEarTag("");
      setName("");
      setSex("");
      setBreed("");
      resetLineage();
      setBirthDate("");
      setWeight("");
      setDeviceIdentifier("");
      setDeviceSerialNumber("");
      setDeviceModel("");
      setDeviceFirmware("");
      setDeviceMacAddress("");
      void queryClient.invalidateQueries({ queryKey: ["animals"] });
    },
  });
  const repairAnimal = (animals.data ?? []).find((animal) => animal.id === repairAnimalId);
  const animalsMissingEsp32 = (animals.data ?? []).filter((animal) => !animal.esp32_device);
  const repairDeviceMutation = useMutation({
    mutationFn: () => createEsp32Device({
      farm_id: repairAnimal?.farm_id ?? "",
      animal_id: repairAnimalId,
      device_identifier: repairDeviceIdentifier.trim(),
      serial_number: repairSerialNumber.trim(),
      device_model: repairDeviceModel.trim(),
      firmware_version: repairFirmware.trim(),
      mac_address: repairMacAddress.trim() || undefined,
      status: "OFFLINE",
    }),
    onSuccess: () => {
      setRepairAnimalId("");
      setRepairDeviceIdentifier("");
      setRepairSerialNumber("");
      setRepairDeviceModel("");
      setRepairFirmware("");
      setRepairMacAddress("");
      void queryClient.invalidateQueries({ queryKey: ["animals"] });
    },
  });
  const creationError = isAxiosError(createMutation.error) ? (createMutation.error.response?.data?.detail as string | undefined) : undefined;

  return <Stack spacing={3}>
    {canManage ? <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap flexWrap="wrap"><Button variant={openForm === "add" ? "contained" : "outlined"} startIcon={<AddIcon />} aria-expanded={openForm === "add"} aria-controls="animal-add-form" onClick={() => toggleForm("add")}>{t("animals.addTitle")}</Button><Button variant={openForm === "attach" ? "contained" : "outlined"} startIcon={<LinkIcon />} aria-expanded={openForm === "attach"} aria-controls="animal-attach-form" disabled={animalsMissingEsp32.length === 0} onClick={() => toggleForm("attach")}>{t("animals.attachTitle")}</Button><Button variant="outlined" startIcon={<ChildFriendlyIcon />} onClick={() => navigate("/animals/births/new")}>{t("animals.declareBirth")}</Button></Stack> : null}
    {canManage ? <Collapse in={openForm === "add"} onEntered={revealForm} sx={{ "&.MuiCollapse-hidden": { display: "none" } }} ><Paper id="animal-add-form" component="form" elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }} onSubmit={(event) => { event.preventDefault(); createMutation.mutate(); }}><Stack spacing={2}>
      <Box><Typography variant="h6">{t("animals.addTitle")}</Typography><Typography variant="body2" color="text.secondary">{t("animals.addDescription")}</Typography></Box>
      <Typography fontWeight={700}>{t("animals.animalDetails")}</Typography>
      <Grid container spacing={1.5}>
        <Grid item xs={12} md={4}><FormControl fullWidth required><InputLabel id="animal-farm">{t("common.farm")}</InputLabel><Select labelId="animal-farm" label={t("common.farm")} value={farmId} onChange={(event) => { setFarmId(event.target.value); resetLineage(); createMutation.reset(); }}>{(farms.data ?? []).map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}</Select></FormControl></Grid>
        <Grid item xs={12} md={4}><TextField label={t("animals.earTag")} value={earTag} onChange={(event) => setEarTag(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("animals.name")} value={name} onChange={(event) => setName(event.target.value)} fullWidth /></Grid>
        <Grid item xs={12} md={4}><FormControl fullWidth><InputLabel id="animal-species">{t("animals.species")}</InputLabel><Select labelId="animal-species" label={t("animals.species")} value={species} onChange={(event) => { setSpecies(event.target.value as Species); setBreed(""); resetLineage(); }}>{SPECIES.map((value) => <MenuItem key={value} value={value}>{enumLabel("species", value)}</MenuItem>)}</Select></FormControl></Grid>
        <Grid item xs={12} md={4}><FormControl fullWidth required><InputLabel id="animal-sex">{t("animals.sex")}</InputLabel><Select labelId="animal-sex" label={t("animals.sex")} value={sex} onChange={(event) => { setSex(event.target.value as Sex); createMutation.reset(); }}>{(["FEMALE", "MALE"] as const).map((value) => <MenuItem key={value} value={value}>{enumLabel("sex", value)}</MenuItem>)}</Select></FormControl></Grid>
        <Grid item xs={12} md={4}><BreedField key={species} species={species} value={breed} onChange={setBreed} required /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("animals.birthDate")} type="date" value={birthDate} onChange={(event) => setBirthDate(event.target.value)} InputLabelProps={{ shrink: true }} inputProps={{ max: todayIsoDate() }} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("animals.startingWeight")} type="number" value={weight} onChange={(event) => setWeight(event.target.value)} inputProps={{ min: 0.1, step: 0.1 }} required fullWidth /></Grid>
      </Grid>
      <Box><Typography fontWeight={700}>{t("pedigree.title")}</Typography><Typography variant="body2" color="text.secondary">{t("pedigree.help")}</Typography></Box>
      <Grid container spacing={1.5}>
        <Grid item xs={12} lg={6}><ParentPicker role="mother" draft={mother} onChange={setMother} candidates={parentCandidates} species={species} maxBirthDate={birthDate || todayIsoDate()} /></Grid>
        <Grid item xs={12} lg={6}><ParentPicker role="father" draft={father} onChange={setFather} candidates={parentCandidates} species={species} maxBirthDate={birthDate || todayIsoDate()} /></Grid>
      </Grid>
      <Typography fontWeight={700}>{t("animals.esp32Details")}</Typography>
      <Grid container spacing={1.5}>
        <Grid item xs={12} md={4}><TextField label={t("common.esp32DeviceId")} value={deviceIdentifier} onChange={(event) => setDeviceIdentifier(event.target.value)} helperText={t("animals.deviceIdHelper")} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.serialNumber")} value={deviceSerialNumber} onChange={(event) => setDeviceSerialNumber(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.deviceModel")} value={deviceModel} onChange={(event) => setDeviceModel(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.firmwareVersion")} value={deviceFirmware} onChange={(event) => setDeviceFirmware(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.macAddressOptional")} value={deviceMacAddress} onChange={(event) => setDeviceMacAddress(event.target.value)} fullWidth /></Grid>
        <Grid item xs={12} md={4}><Button type="submit" variant="contained" fullWidth disabled={!farmId || !earTag.trim() || !sex || !breed.trim() || !parentDraftComplete(mother) || !parentDraftComplete(father) || !birthDate || birthDate > todayIsoDate() || Number(weight) <= 0 || !deviceIdentifier.trim() || !deviceSerialNumber.trim() || !deviceModel.trim() || !deviceFirmware.trim() || !canCreateForSelectedFarm || createMutation.isPending}>{t("animals.addButton")}</Button></Grid>
      </Grid>
      {farmId && selectedFarm.data && !canCreateForSelectedFarm ? <Alert severity="warning">{t("animals.noPermission")}</Alert> : null}
      {createMutation.isError ? <Alert severity="error">{translateApiError(t, createMutation.error, creationError ?? t("animals.addError"))}</Alert> : null}
    </Stack></Paper></Collapse> : null}
    {canManage && animalsMissingEsp32.length > 0 ? <Collapse in={openForm === "attach"} onEntered={revealForm} sx={{ "&.MuiCollapse-hidden": { display: "none" } }} ><Paper id="animal-attach-form" component="form" elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }} onSubmit={(event) => { event.preventDefault(); repairDeviceMutation.mutate(); }}><Stack spacing={2}>
      <Box><Typography variant="h6">{t("animals.attachTitle")}</Typography><Typography variant="body2" color="text.secondary">{t("animals.attachDescription")}</Typography></Box>
      <Grid container spacing={1.5}>
        <Grid item xs={12} md={4}><FormControl fullWidth required><InputLabel id="repair-animal">{t("common.animal")}</InputLabel><Select labelId="repair-animal" label={t("common.animal")} value={repairAnimalId} onChange={(event) => setRepairAnimalId(event.target.value)}>{animalsMissingEsp32.map((animal) => <MenuItem key={animal.id} value={animal.id}>{animal.name ?? animal.ear_tag} ({animal.ear_tag})</MenuItem>)}</Select></FormControl></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.esp32DeviceId")} value={repairDeviceIdentifier} onChange={(event) => setRepairDeviceIdentifier(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.serialNumber")} value={repairSerialNumber} onChange={(event) => setRepairSerialNumber(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.deviceModel")} value={repairDeviceModel} onChange={(event) => setRepairDeviceModel(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.firmwareVersion")} value={repairFirmware} onChange={(event) => setRepairFirmware(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label={t("common.macAddressOptional")} value={repairMacAddress} onChange={(event) => setRepairMacAddress(event.target.value)} fullWidth /></Grid>
        <Grid item xs={12}><Button type="submit" variant="contained" disabled={!repairAnimalId || !repairDeviceIdentifier.trim() || !repairSerialNumber.trim() || !repairDeviceModel.trim() || !repairFirmware.trim() || repairDeviceMutation.isPending}>{t("animals.attachButton")}</Button></Grid>
      </Grid>
      {repairDeviceMutation.isError ? <Alert severity="error">{t("animals.attachError")}</Alert> : null}
    </Stack></Paper></Collapse> : null}
    {animals.isError ? <Alert severity="error">{t("animals.loadError")}</Alert> : null}
    {animals.data?.length ? <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label={t("movements.filterLabel")}>{(["herd", "left", "all"] as const).map((value) => <Chip key={value} label={t(`movements.filter.${value}`, { count: value === "all" ? animals.data.length : animals.data.filter((animal) => (value === "herd") === inHerd(animal)).length })} color={herdFilter === value ? "primary" : "default"} onClick={() => setHerdFilter(value)} sx={{ minHeight: 36 }} />)}</Stack> : null}
    <FarmFilterButtons farms={visibleFarms.data ?? []} value={listFarmId} onChange={setListFarmId} />
    <AnimalList animals={shownAnimals} />
    {animals.data?.length === 0 ? <Alert severity="info">{t("animals.empty")}</Alert> : null}
    {animals.data?.length && shownAnimals.length === 0 ? <Typography color="text.secondary">{t("movements.filterEmpty")}</Typography> : null}
  </Stack>;
}
