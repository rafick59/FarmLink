import PetsIcon from "@mui/icons-material/Pets";
import { isAxiosError } from "axios";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Alert, Box, Button, Chip, Container, FormControl, Grid, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { getFarm } from "../api/farmApi";
import { createAnimal, createEsp32Device, getAnimals } from "../api/livestockApi";
import { getFarms } from "../api/operationsApi";
import { useAuthStore } from "../store/authStore";

function canManageAnimals(user: ReturnType<typeof useAuthStore.getState>["user"]) {
  return Boolean(user?.is_superuser || user?.roles.some((role) => ["SYSTEM_ADMIN", "FARM_OWNER", "FARM_MANAGER"].includes(role.name)));
}

export function AnimalsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const canManage = canManageAnimals(user);
  const animals = useQuery({ queryKey: ["animals"], queryFn: getAnimals });
  const farms = useQuery({ queryKey: ["operations", "farms"], queryFn: getFarms, enabled: canManage });
  const [farmId, setFarmId] = useState("");
  const [earTag, setEarTag] = useState("");
  const [name, setName] = useState("");
  const [species, setSpecies] = useState<"COW" | "SHEEP" | "GOAT">("COW");
  const [ageMonths, setAgeMonths] = useState("");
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
  const createMutation = useMutation({
    mutationFn: () => createAnimal({
      farm_id: farmId,
      ear_tag: earTag.trim(),
      name: name.trim() || undefined,
      species,
      age_months: Number(ageMonths),
      weight: Number(weight),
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
      setAgeMonths("");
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

  return <Container maxWidth="xl" sx={{ py: 4 }}><Stack spacing={3}>
    <Box><Stack direction="row" spacing={1} alignItems="center"><PetsIcon color="primary" /><Typography variant="h4">Animals</Typography></Stack><Typography color="text.secondary" sx={{ mt: 1 }}>Keep track of your animals, their devices, and their current status.</Typography></Box>
    {canManage ? <Paper component="form" elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }} onSubmit={(event) => { event.preventDefault(); createMutation.mutate(); }}><Stack spacing={2}>
      <Box><Typography variant="h6">Add animal and ESP32</Typography><Typography variant="body2" color="text.secondary">Every animal is registered together with its own ESP32. Use the identifier sent by the physical device so nearby LoRa gateways can recognize it.</Typography></Box>
      <Typography fontWeight={700}>Animal details</Typography>
      <Grid container spacing={1.5}>
        <Grid item xs={12} md={4}><FormControl fullWidth required><InputLabel id="animal-farm">Farm</InputLabel><Select labelId="animal-farm" label="Farm" value={farmId} onChange={(event) => { setFarmId(event.target.value); createMutation.reset(); }}>{(farms.data ?? []).map((farm) => <MenuItem key={farm.id} value={farm.id}>{farm.name}</MenuItem>)}</Select></FormControl></Grid>
        <Grid item xs={12} md={4}><TextField label="Ear tag" value={earTag} onChange={(event) => setEarTag(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="Name" value={name} onChange={(event) => setName(event.target.value)} fullWidth /></Grid>
        <Grid item xs={12} md={4}><FormControl fullWidth><InputLabel id="animal-species">Species</InputLabel><Select labelId="animal-species" label="Species" value={species} onChange={(event) => setSpecies(event.target.value as typeof species)}><MenuItem value="COW">Cattle</MenuItem><MenuItem value="SHEEP">Sheep</MenuItem><MenuItem value="GOAT">Goat</MenuItem></Select></FormControl></Grid>
        <Grid item xs={12} md={4}><TextField label="Age when added (months)" type="number" value={ageMonths} onChange={(event) => setAgeMonths(event.target.value)} inputProps={{ min: 0, step: 1 }} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="Starting weight (kg)" type="number" value={weight} onChange={(event) => setWeight(event.target.value)} inputProps={{ min: 0.1, step: 0.1 }} required fullWidth /></Grid>
      </Grid>
      <Typography fontWeight={700}>ESP32 details</Typography>
      <Grid container spacing={1.5}>
        <Grid item xs={12} md={4}><TextField label="ESP32 device ID / LoRa DevEUI" value={deviceIdentifier} onChange={(event) => setDeviceIdentifier(event.target.value)} helperText="The unique identifier transmitted by this device" required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="Serial number" value={deviceSerialNumber} onChange={(event) => setDeviceSerialNumber(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="Device model" value={deviceModel} onChange={(event) => setDeviceModel(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="Firmware version" value={deviceFirmware} onChange={(event) => setDeviceFirmware(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="MAC address (optional)" value={deviceMacAddress} onChange={(event) => setDeviceMacAddress(event.target.value)} fullWidth /></Grid>
        <Grid item xs={12} md={4}><Button type="submit" variant="contained" fullWidth disabled={!farmId || !earTag.trim() || ageMonths === "" || Number(ageMonths) < 0 || Number(weight) <= 0 || !deviceIdentifier.trim() || !deviceSerialNumber.trim() || !deviceModel.trim() || !deviceFirmware.trim() || !canCreateForSelectedFarm || createMutation.isPending}>Add animal and ESP32</Button></Grid>
      </Grid>
      {farmId && selectedFarm.data && !canCreateForSelectedFarm ? <Alert severity="warning">You can view this farm but do not have permission to add animals to it. Ask an administrator to assign you as its owner or manager.</Alert> : null}
      {createMutation.isError ? <Alert severity="error">{creationError ?? "Unable to add the animal. Check the farm permission and ear tag."}</Alert> : null}
    </Stack></Paper> : null}
    {canManage && animalsMissingEsp32.length > 0 ? <Paper component="form" elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider" }} onSubmit={(event) => { event.preventDefault(); repairDeviceMutation.mutate(); }}><Stack spacing={2}>
      <Box><Typography variant="h6">Attach ESP32 to an existing animal</Typography><Typography variant="body2" color="text.secondary">These older animal records were created before ESP32 registration became mandatory. Enter the information from the physical device to complete them safely.</Typography></Box>
      <Grid container spacing={1.5}>
        <Grid item xs={12} md={4}><FormControl fullWidth required><InputLabel id="repair-animal">Animal</InputLabel><Select labelId="repair-animal" label="Animal" value={repairAnimalId} onChange={(event) => setRepairAnimalId(event.target.value)}>{animalsMissingEsp32.map((animal) => <MenuItem key={animal.id} value={animal.id}>{animal.name ?? animal.ear_tag} ({animal.ear_tag})</MenuItem>)}</Select></FormControl></Grid>
        <Grid item xs={12} md={4}><TextField label="ESP32 device ID / LoRa DevEUI" value={repairDeviceIdentifier} onChange={(event) => setRepairDeviceIdentifier(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="Serial number" value={repairSerialNumber} onChange={(event) => setRepairSerialNumber(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="Device model" value={repairDeviceModel} onChange={(event) => setRepairDeviceModel(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="Firmware version" value={repairFirmware} onChange={(event) => setRepairFirmware(event.target.value)} required fullWidth /></Grid>
        <Grid item xs={12} md={4}><TextField label="MAC address (optional)" value={repairMacAddress} onChange={(event) => setRepairMacAddress(event.target.value)} fullWidth /></Grid>
        <Grid item xs={12}><Button type="submit" variant="contained" disabled={!repairAnimalId || !repairDeviceIdentifier.trim() || !repairSerialNumber.trim() || !repairDeviceModel.trim() || !repairFirmware.trim() || repairDeviceMutation.isPending}>Attach ESP32</Button></Grid>
      </Grid>
      {repairDeviceMutation.isError ? <Alert severity="error">The ESP32 could not be attached. Check that its device ID is unique and that the selected animal does not already have an active ESP32.</Alert> : null}
    </Stack></Paper> : null}
    {animals.isError ? <Alert severity="error">Unable to load animals.</Alert> : null}
    <Grid container spacing={2}>{(animals.data ?? []).map((animal) => <Grid item xs={12} md={6} lg={4} key={animal.id}><Paper elevation={0} sx={{ p: 2.5, border: 1, borderColor: "divider", height: "100%", cursor: "pointer" }} onClick={() => navigate(`/animals/${animal.id}`)}><Stack spacing={1.25}><Stack direction="row" justifyContent="space-between" spacing={1}><Typography variant="h6">{animal.name ?? animal.ear_tag}</Typography><Chip label={animal.status} size="small" color={animal.status === "ACTIVE" ? "success" : "warning"} /></Stack><Typography color="text.secondary">{animal.ear_tag} · {animal.species}{animal.breed ? ` · ${animal.breed}` : ""}</Typography><Typography variant="body2">Age: {animal.age_months == null ? "Not recorded" : `${animal.age_months} months`} · Weight: {animal.weight == null ? "Not recorded" : `${animal.weight} kg`}</Typography><Typography variant="body2">ESP32: {animal.esp32_device?.device_identifier ?? "Not assigned"}</Typography><Typography variant="body2">Battery: {animal.esp32_device?.battery_level == null ? "—" : `${animal.esp32_device.battery_level}%`}</Typography></Stack></Paper></Grid>)}</Grid>
    {animals.data?.length === 0 ? <Alert severity="info">No animals are recorded for your assigned farms yet.</Alert> : null}
  </Stack></Container>;
}
