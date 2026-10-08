import ArticleOutlinedIcon from "@mui/icons-material/ArticleOutlined";
import ChecklistOutlinedIcon from "@mui/icons-material/ChecklistOutlined";
import CloseIcon from "@mui/icons-material/Close";
import MapIcon from "@mui/icons-material/Map";
import PeopleIcon from "@mui/icons-material/People";
import PetsIcon from "@mui/icons-material/Pets";
import SearchIcon from "@mui/icons-material/Search";
import {
  Alert,
  Box,
  CircularProgress,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  ListSubheader,
  Stack,
  Typography,
  useMediaQuery,
} from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";

import { searchEverything, type SearchGroup } from "../../api/searchApi";
import { useOnline } from "../documents/documentHelpers";
import { SearchField } from "./SearchField";

const GROUPS: { key: SearchGroup; icon: ReactNode }[] = [
  { key: "animals", icon: <PetsIcon /> },
  { key: "tasks", icon: <ChecklistOutlinedIcon /> },
  { key: "documents", icon: <ArticleOutlinedIcon /> },
  { key: "people", icon: <PeopleIcon /> },
  { key: "farms", icon: <MapIcon /> },
];

/** Waits for the typing to pause before asking the server. */
function useSettled(value: string, delay = 300): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return settled;
}

/** The magnifier of the top bar: one search across animals, tasks, documents, people, farms. */
export function GlobalSearch() {
  const { t } = useTranslation();
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  const navigate = useNavigate();
  const online = useOnline();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const settled = useSettled(query.trim());
  const ready = settled.replace(/\s/g, "").length >= 2;

  // « / » opens the search on a computer, unless one is typing somewhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)));
      if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const results = useQuery({
    queryKey: ["search", settled],
    queryFn: ({ signal }) => searchEverything(settled, signal),
    enabled: open && ready,
    staleTime: 30_000,
  });
  const data = results.data;
  const total = data ? GROUPS.reduce((sum, group) => sum + data[group.key].length, 0) : 0;

  const close = () => {
    setOpen(false);
    setQuery("");
  };
  const go = (link: string) => {
    close();
    navigate(link);
  };

  return (
    <>
      <IconButton aria-label={t("globalSearch.open")} aria-keyshortcuts="/" color="inherit" onClick={() => setOpen(true)} sx={{ width: 44, height: 44 }}>
        <SearchIcon />
      </IconButton>
      <Dialog
        open={open}
        onClose={close}
        fullScreen={phone}
        fullWidth
        maxWidth="sm"
        PaperProps={{ sx: phone ? undefined : { alignSelf: "flex-start", mt: 8 } }}
      >
        <DialogTitle sx={{ display: "flex", alignItems: "center", gap: 1, pb: 1 }}>
          <Box sx={{ flexGrow: 1, pt: 1 }}>
            <SearchField value={query} onChange={setQuery} placeholder={t("globalSearch.placeholder")} label={t("globalSearch.title")} autoFocus />
          </Box>
          <IconButton aria-label={t("globalSearch.close")} onClick={close} sx={{ width: 44, height: 44 }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ px: { xs: 1, sm: 2 }, minHeight: phone ? undefined : 240 }}>
          {!online ? <Alert severity="info" sx={{ mb: 1 }}>{t("globalSearch.offline")}</Alert> : null}
          {!ready ? <Typography color="text.secondary" sx={{ p: 1 }}>{t("globalSearch.hint")}</Typography> : null}
          {ready && results.isFetching && !data ? (
            <Stack alignItems="center" sx={{ p: 3 }}>
              <CircularProgress size={28} />
            </Stack>
          ) : null}
          {ready && results.isError ? <Alert severity="error">{t("globalSearch.error")}</Alert> : null}
          {ready && data && total === 0 ? <Typography color="text.secondary" sx={{ p: 1 }}>{t("search.noResult", { query: settled })}</Typography> : null}
          {ready && data
            ? GROUPS.filter((group) => data[group.key].length).map((group) => (
                <List
                  key={group.key}
                  subheader={
                    <ListSubheader disableSticky sx={{ bgcolor: "transparent", fontWeight: 800, lineHeight: "36px" }}>
                      {t(`globalSearch.groups.${group.key}`)}
                    </ListSubheader>
                  }
                >
                  {data[group.key].map((hit) => (
                    <ListItemButton key={`${group.key}-${hit.id}`} onClick={() => go(hit.link)} sx={{ minHeight: 56, borderRadius: 2 }}>
                      <ListItemIcon sx={{ minWidth: 40, color: "primary.main" }}>{group.icon}</ListItemIcon>
                      <ListItemText
                        primary={hit.title}
                        secondary={hit.subtitle}
                        primaryTypographyProps={{ fontWeight: 700, dir: "auto" }}
                        secondaryTypographyProps={{ dir: "auto", sx: { overflowWrap: "anywhere" } }}
                      />
                    </ListItemButton>
                  ))}
                </List>
              ))
            : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
