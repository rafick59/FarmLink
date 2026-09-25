import AccountTreeIcon from "@mui/icons-material/AccountTree";
import FemaleIcon from "@mui/icons-material/Female";
import MaleIcon from "@mui/icons-material/Male";
import { Alert, Box, ButtonBase, Chip, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { getAnimalFamily } from "../../api/livestockApi";
import { useFormatters } from "../../i18n/format";
import type { FamilyMember } from "../../types/livestock";
import { buildFamilyLayout, type PlacedMember } from "./familyLayout";

function displayName(member: FamilyMember) {
  return member.name ? `${member.name} (${member.ear_tag})` : member.ear_tag;
}

function ancestorTitle(t: TFunction, index: number) {
  if (index === 0) return t("family.parents");
  if (index === 1) return t("family.grandparents");
  if (index === 2) return t("family.greatGrandparents");
  return t("family.ancestorsGeneration", { value: index + 1 });
}

function descendantTitle(t: TFunction, index: number) {
  if (index === 0) return t("family.children");
  if (index === 1) return t("family.grandchildren");
  return t("family.descendantsGeneration", { value: index + 1 });
}

/** Arbre familial complet : ancêtres en haut (les plus anciens d'abord), l'animal, puis ses descendants. */
export function FamilyTree({ animalId }: { animalId: string }) {
  const { t } = useTranslation();
  const family = useQuery({ queryKey: ["animal-family", animalId], queryFn: () => getAnimalFamily(animalId) });
  const layout = family.data ? buildFamilyLayout(family.data.members, animalId) : null;

  const relationCaption = (item: PlacedMember) =>
    item.relation === "child"
      ? null
      : t(item.relation === "mother" ? "pedigree.motherOf" : "pedigree.fatherOf", { name: item.relativeOf.name ?? item.relativeOf.ear_tag });

  return (
    <Stack spacing={2}>
      <Stack direction="row" spacing={1} alignItems="center">
        <AccountTreeIcon color="primary" />
        <Typography variant="h5">{t("family.title")}</Typography>
      </Stack>
      {family.isPending ? <CircularProgress aria-label={t("family.loading")} /> : null}
      {family.isError ? <Alert severity="error">{t("family.error")}</Alert> : null}
      {layout ? (
        <Paper elevation={0} sx={{ p: { xs: 1.5, sm: 2.5 }, border: 1, borderColor: "divider" }}>
          <Stack spacing={2.5}>
            {[...layout.ancestors].reverse().map((level, reversedIndex) => {
              const index = layout.ancestors.length - 1 - reversedIndex;
              return (
                <Generation key={`ancestors-${index}`} title={ancestorTitle(t, index)}>
                  {level.map((item) => (
                    <MemberCard key={item.member.id} member={item.member} caption={relationCaption(item)} />
                  ))}
                </Generation>
              );
            })}
            <Generation title={t("family.thisAnimal")}>
              <MemberCard member={layout.focus} focused />
            </Generation>
            {layout.siblings.length ? (
              <Generation title={t("family.siblings")}>
                {layout.siblings.map((sibling) => (
                  <MemberCard
                    key={sibling.member.id}
                    member={sibling.member}
                    caption={t(sibling.kind === "full" ? "family.fullSibling" : sibling.kind === "sameMother" ? "family.sameMother" : "family.sameFather")}
                  />
                ))}
              </Generation>
            ) : null}
            {layout.descendants.map((level, index) => (
              <Generation key={`descendants-${index}`} title={descendantTitle(t, index)}>
                {level.map((item) => (
                  <MemberCard key={item.member.id} member={item.member} caption={index > 0 ? displayName(item.relativeOf) : null} />
                ))}
              </Generation>
            ))}
            {!layout.ancestors.length && !layout.siblings.length && !layout.descendants.length ? (
              <Typography color="text.secondary">{t("family.empty")}</Typography>
            ) : null}
          </Stack>
        </Paper>
      ) : null}
    </Stack>
  );
}

function Generation({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="section">
      <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700, letterSpacing: 0.5 }}>
        {title}
      </Typography>
      <Box sx={{ display: "grid", gap: 1.5, gridTemplateColumns: { xs: "1fr", sm: "repeat(auto-fill, minmax(240px, 1fr))" }, mt: 0.5 }}>
        {children}
      </Box>
    </Box>
  );
}

function MemberCard({ member, caption, focused = false }: { member: FamilyMember; caption?: string | null; focused?: boolean }) {
  const { t } = useTranslation();
  const { breedLabel, enumLabel, formatDate, formatAge } = useFormatters();
  const navigate = useNavigate();
  const SexIcon = member.sex === "FEMALE" ? FemaleIcon : member.sex === "MALE" ? MaleIcon : null;

  return (
    <ButtonBase
      onClick={() => navigate(`/animals/${member.id}`)}
      disabled={focused}
      sx={{ display: "block", textAlign: "start", borderRadius: 2, width: "100%" }}
    >
      <Paper
        variant="outlined"
        sx={{
          p: 1.5,
          minHeight: 44,
          height: "100%",
          borderWidth: focused ? 2 : 1,
          borderColor: focused ? "primary.main" : "divider",
          bgcolor: member.origin === "ANCESTOR" ? "action.hover" : "background.paper",
          "&:hover": focused ? undefined : { borderColor: "primary.main" },
        }}
      >
        <Stack spacing={0.5}>
          <Stack direction="row" spacing={0.75} alignItems="center">
            {SexIcon ? <SexIcon fontSize="small" aria-label={enumLabel("sex", member.sex ?? "")} /> : null}
            <Typography fontWeight={700} sx={{ overflowWrap: "anywhere" }}>{displayName(member)}</Typography>
          </Stack>
          {caption ? <Typography variant="body2" color="text.secondary">{caption}</Typography> : null}
          <Typography variant="body2">
            {[member.breed ? breedLabel(member.breed) : null, member.birth_date ? `${formatDate(member.birth_date)} · ${formatAge(member.birth_date)}` : null]
              .filter(Boolean)
              .join(" · ") || t("common.birthDateUnknown")}
          </Typography>
          {member.origin !== "ACQUIRED" ? (
            <Box>
              <Chip
                size="small"
                variant="outlined"
                color={member.origin === "ANCESTOR" ? "default" : "success"}
                label={member.origin === "ANCESTOR" ? t("pedigree.offFarm") : enumLabel("origin", member.origin)}
              />
            </Box>
          ) : null}
        </Stack>
      </Paper>
    </ButtonBase>
  );
}
