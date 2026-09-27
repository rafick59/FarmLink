import AssignmentIcon from "@mui/icons-material/Assignment";
import ChildFriendlyIcon from "@mui/icons-material/ChildFriendly";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Container,
  Stack,
  Tab,
  Tabs,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { getAnimal } from "../api/livestockApi";
import { BackIcon } from "../components/BackIcon";
import { HerdPanel } from "../features/animals/HerdPanel";
import { EditAnimalDialog } from "../features/animals/EditAnimalDialog";
import { isVeterinarianOnly } from "../features/authentication/access";
import { AnimalDocuments } from "../features/documents/AnimalDocuments";
import { AnimalOverview } from "../features/records/AnimalOverview";
import { DiagnosesPanel } from "../features/records/DiagnosesPanel";
import { HealthRegistersPanel } from "../features/records/HealthRegistersPanel";
import { QuickEntryPanel } from "../features/records/QuickEntryPanel";
import { TreatmentsPanel } from "../features/records/TreatmentsPanel";
import { useFormatters } from "../i18n/format";
import { useAuthStore } from "../store/authStore";

type TabName = "overview" | "health" | "registers" | "documents" | "quick";
const TABS: TabName[] = ["overview", "health", "registers", "documents", "quick"];

export function RecordsPage() {
  const { t } = useTranslation();
  const { enumLabel, breedLabel } = useFormatters();
  const navigate = useNavigate();
  const { animalId: routeAnimalId } = useParams<{ animalId: string }>();
  const user = useAuthStore((state) => state.user);
  const canManage = Boolean(
    user?.is_superuser ||
      user?.roles.some((role) =>
        ["SYSTEM_ADMIN", "FARM_OWNER", "FARM_MANAGER"].includes(role.name),
      ),
  );
  const animalId = routeAnimalId ?? "";
  const animalQuery = useQuery({
    queryKey: ["animal", animalId],
    queryFn: () => getAnimal(animalId),
    enabled: Boolean(animalId),
  });
  const [tab, setTab] = useState<TabName>("overview");
  const [editing, setEditing] = useState(false);

  const animal = animalQuery.data;
  const offFarm = animal?.origin === "ANCESTOR";
  // An off-farm ancestor only ever has its lineage: never leave a hidden tab selected.
  const activeTab: TabName = offFarm ? "overview" : tab;

  return (
    <Container maxWidth="xl" sx={{ py: 4 }}>
      <Stack spacing={3}>
        <Box>
          <Stack direction="row" spacing={1} alignItems="center">
            <AssignmentIcon color="primary" />
            <Typography variant="h4">{t("records.title")}</Typography>
          </Stack>
          <Typography color="text.secondary" sx={{ mt: 1 }}>
            {t("records.subtitle")}
          </Typography>
        </Box>


        {!animalId ? (
          <HerdPanel />
        ) : animalQuery.isPending ? (
          <CircularProgress aria-label={t("animalDetail.loading")} />
        ) : animalQuery.isError || !animal ? (
          <Alert severity="error">{t("animalDetail.notFound")}</Alert>
        ) : (
          <>
            <Box>
              <Button
                variant="text"
                startIcon={<BackIcon />}
                onClick={() => navigate("/records")}
                sx={{ mb: 1 }}
              >
                {t("records.backToList")}
              </Button>
              <Stack
                direction={{ xs: "column", sm: "row" }}
                justifyContent="space-between"
                spacing={1}
              >
                <Box>
                  <Typography variant="h5">{animal.name ?? animal.ear_tag}</Typography>
                  <Typography color="text.secondary">
                    {animal.ear_tag} · {enumLabel("species", animal.species)}
                    {animal.sex ? ` · ${enumLabel("sex", animal.sex)}` : ""}
                    {animal.breed ? ` · ${breedLabel(animal.breed)}` : ""}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                  {offFarm ? (
                    <Chip label={t("pedigree.offFarm")} variant="outlined" />
                  ) : (
                    <Chip
                      label={enumLabel("animalStatus", animal.status)}
                      color={animal.status === "ACTIVE" ? "success" : "warning"}
                    />
                  )}
                </Stack>
              </Stack>
              {canManage ? (
                <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" sx={{ mt: 2 }}>
                  <Button
                    variant="outlined"
                    startIcon={<EditOutlinedIcon />}
                    onClick={() => setEditing(true)}
                  >
                    {t("editAnimal.button")}
                  </Button>
                  {animal.sex === "FEMALE" && !offFarm ? (
                    <Button
                      variant="contained"
                      startIcon={<ChildFriendlyIcon />}
                      onClick={() => navigate(`/animals/births/new?mother=${animal.id}`)}
                    >
                      {t("animals.declareBirth")}
                    </Button>
                  ) : null}
                </Stack>
              ) : null}
            </Box>
            {editing ? (
              <EditAnimalDialog animal={animal} open={editing} onClose={() => setEditing(false)} />
            ) : null}

            <Tabs
              value={activeTab}
              onChange={(_, value: TabName) => setTab(value)}
              variant="scrollable"
              scrollButtons="auto"
              allowScrollButtonsMobile
            >
              {TABS.filter((name) => !(offFarm && name !== "overview"))
                .filter((name) => !(name === "quick" && isVeterinarianOnly(user)))
                .map((name) => (
                  <Tab
                    key={name}
                    value={name}
                    label={t(`records.tabs.${name}`)}
                    sx={{ minHeight: 48 }}
                  />
                ))}
            </Tabs>

            {activeTab === "overview" ? <AnimalOverview animal={animal} /> : null}
            {activeTab === "health" ? (
              <Stack spacing={4}>
                <DiagnosesPanel animalId={animal.id} />
                <TreatmentsPanel animalId={animal.id} />
              </Stack>
            ) : null}
            {activeTab === "registers" ? <HealthRegistersPanel animalId={animal.id} /> : null}
            {activeTab === "documents" ? <AnimalDocuments animalId={animal.id} /> : null}
            {activeTab === "quick" ? <QuickEntryPanel animalId={animal.id} /> : null}
          </>
        )}
      </Stack>
    </Container>
  );
}
