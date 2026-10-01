import AddAPhotoOutlinedIcon from "@mui/icons-material/AddAPhotoOutlined";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutline";
import PentagonOutlinedIcon from "@mui/icons-material/PentagonOutlined";
import SaveOutlinedIcon from "@mui/icons-material/SaveOutlined";
import ShowChartIcon from "@mui/icons-material/ShowChart";
import SwapVertIcon from "@mui/icons-material/SwapVert";
import UndoIcon from "@mui/icons-material/Undo";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  Divider,
  FormControl,
  FormControlLabel,
  FormGroup,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  Typography,
} from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";

import {
  fetchReferenceImage,
  saveDrawings,
  takeReference,
  type Camera,
  type CameraLine,
  type CameraPlace,
  type CountedAnimal,
  type ImagePoint,
  type PlaceKind,
  type PlaceRules,
} from "../../../api/camerasApi";
import { getFarmZones } from "../../../api/farmApi";
import { ConfirmDialog } from "../../../components/ConfirmDialog";
import { useFormatters } from "../../../i18n/format";
import { useCameraError } from "../cameraErrors";
import { DrawingCanvas, type Mode, type Selection } from "./DrawingCanvas";
import {
  MAX_LINE_POINTS,
  MAX_LINES,
  MAX_PLACE_POINTS,
  MAX_PLACES,
  PLACE_KINDS,
  flipSide,
  newLine,
  newPlace,
  nextName,
  problems,
  sameDrawings,
  warnings,
  type Drawings,
} from "./drawingModel";
import { LiveAnalysisPanel } from "./LiveAnalysisPanel";
import { LiveUnderlay } from "./LiveUnderlay";
import { useLiveAnalysis } from "./useLiveAnalysis";

const COUNTED: CountedAnimal[] = ["vache", "mouton", "chevre", "humain"];
const RULES: (keyof PlaceRules)[] = ["human_alert", "animal_alert", "dog_alert", "track_time"];

/** Full screen: draw places and crossing lines on the camera's reference image. */
export function DrawingEditor({ farmId, camera, onClose }: { farmId: string; camera: Camera; onClose: () => void }) {
  const { t } = useTranslation();
  const { formatDateTime } = useFormatters();
  const errorText = useCameraError();
  const queryClient = useQueryClient();
  const [current, setCurrent] = useState(camera);
  const saved: Drawings = useMemo(() => ({ places: current.places ?? [], lines: current.lines ?? [] }), [current]);
  const [drawings, setDrawings] = useState<Drawings>(saved);
  const [selection, setSelection] = useState<Selection>(null);
  const [mode, setMode] = useState<Mode>("select");
  const [draft, setDraft] = useState<ImagePoint[]>([]);
  const [kind, setKind] = useState<PlaceKind>("auge");
  const [live, setLive] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const analysis = useLiveAnalysis(farmId, camera.id, live);
  const zones = useQuery({ queryKey: ["farm-zones", farmId], queryFn: () => getFarmZones(farmId) });
  const zoneName = (id: string | null | undefined) => zones.data?.find((zone) => zone.id === id)?.name ?? t("cameras.drawing.noZone");

  const reference = current.reference;
  const picture = useQuery({
    queryKey: ["camera-reference", current.id, reference?.taken_at],
    queryFn: () => fetchReferenceImage(farmId, current.id),
    enabled: Boolean(reference),
  });
  const [pictureUrl, setPictureUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!picture.data) return undefined;
    const url = URL.createObjectURL(picture.data);
    setPictureUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [picture.data]);

  const refresh = (fresh: Camera) => {
    setCurrent(fresh);
    queryClient.setQueryData<Camera[]>(["cameras", farmId], (list) => list?.map((item) => (item.id === fresh.id ? fresh : item)));
  };
  const shoot = useMutation({ mutationFn: () => takeReference(farmId, current.id), onSuccess: refresh });
  const save = useMutation({
    mutationFn: () => saveDrawings(farmId, current.id, drawings),
    onSuccess: (fresh) => {
      refresh(fresh);
      setDrawings({ places: fresh.places, lines: fresh.lines });
    },
  });

  const dirty = !sameDrawings(drawings, saved);
  const found = problems(drawings);
  const notes = warnings(drawings);
  const itemName = (item: "place" | "line", index: number) => (item === "place" ? drawings.places[index]?.name : drawings.lines[index]?.name) || "…";
  const problemsOf = (item: "place" | "line", index: number) => found.filter((problem) => problem.item === item && problem.index === index);

  const startDrawing = (next: Mode) => {
    setMode(next);
    setDraft([]);
    setSelection(null);
  };
  const addPoint = (point: ImagePoint) => {
    const limit = mode === "place" ? MAX_PLACE_POINTS : MAX_LINE_POINTS;
    setDraft((points) => (points.length >= limit ? points : [...points, point]));
  };
  const finishDraft = () => {
    if (mode === "place" && draft.length >= 3) {
      const place = newPlace(kind, draft, nextName(t(`cameras.drawing.kinds.${kind}`), drawings.places.map((item) => item.name)));
      setDrawings((value) => ({ ...value, places: [...value.places, place] }));
      setSelection({ item: "place", index: drawings.places.length });
    } else if (mode === "line" && draft.length >= 2) {
      const line = newLine(draft, nextName(t("cameras.drawing.lineName"), drawings.lines.map((item) => item.name)));
      setDrawings((value) => ({ ...value, lines: [...value.lines, line] }));
      setSelection({ item: "line", index: drawings.lines.length });
    } else return;
    setMode("select");
    setDraft([]);
  };
  const moveVertex = (item: "place" | "line", index: number, vertex: number, point: ImagePoint) =>
    setDrawings((value) =>
      item === "place"
        ? { ...value, places: value.places.map((place, position) => (position === index ? { ...place, polygon: place.polygon.map((old, at) => (at === vertex ? point : old)) } : place)) }
        : { ...value, lines: value.lines.map((line, position) => (position === index ? { ...line, image: { ...line.image, points: line.image.points.map((old, at) => (at === vertex ? point : old)) } } : line)) },
    );
  const updatePlace = (index: number, changes: Partial<CameraPlace>) =>
    setDrawings((value) => ({ ...value, places: value.places.map((place, position) => (position === index ? { ...place, ...changes } : place)) }));
  const updateLine = (index: number, changes: Partial<CameraLine>) =>
    setDrawings((value) => ({ ...value, lines: value.lines.map((line, position) => (position === index ? { ...line, ...changes } : line)) }));
  const removeSelected = () => {
    if (!selection) return;
    setDrawings((value) =>
      selection.item === "place" ? { ...value, places: value.places.filter((_, index) => index !== selection.index) } : { ...value, lines: value.lines.filter((_, index) => index !== selection.index) },
    );
    setSelection(null);
  };
  const close = () => (dirty ? setConfirmClose(true) : onClose());

  const selectedPlace = selection?.item === "place" ? drawings.places[selection.index] : undefined;
  const selectedLine = selection?.item === "line" ? drawings.lines[selection.index] : undefined;
  const zoneOptions = (except?: string) =>
    (zones.data ?? []).map((zone) => (
      <MenuItem key={zone.id} value={zone.id} disabled={zone.id === except}>{zone.name}</MenuItem>
    ));
  const tooFewZones = zones.isSuccess && zones.data.length < 2;
  const problemText = (item: "place" | "line", index: number) =>
    problemsOf(item, index).map((problem) => t(`cameras.drawing.problems.${problem.code}`)).join(" ");

  return (
    <Dialog open fullScreen onClose={close} aria-labelledby="drawing-title">
      <Stack sx={{ height: "100%" }}>
        {/* Top bar */}
        <Stack direction="row" alignItems="center" spacing={1} sx={{ px: 1.5, py: 1, borderBottom: 1, borderColor: "divider", flexWrap: "wrap", rowGap: 1 }}>
          <IconButton aria-label={t("cameras.drawing.close")} onClick={close} sx={{ width: 44, height: 44 }}>
            <CloseIcon />
          </IconButton>
          <Typography id="drawing-title" variant="h6" component="h2" sx={{ flex: 1, minWidth: 160 }}>
            {t("cameras.drawing.title", { name: current.nom })}
          </Typography>
          {reference ? (
            <ToggleButton value="live" selected={live} onChange={() => setLive(!live)} sx={{ minHeight: 44 }} disabled={!current.enabled || current.statut !== "ok"}>
              <VideocamOutlinedIcon sx={{ mr: 1 }} />
              {t("cameras.drawing.checkLive")}
            </ToggleButton>
          ) : null}
          <Button variant="contained" startIcon={save.isPending ? <CircularProgress size={16} /> : <SaveOutlinedIcon />} onClick={() => save.mutate()} disabled={!reference || !dirty || found.length > 0 || save.isPending || mode !== "select"} sx={{ minHeight: 44 }}>
            {t("cameras.drawing.save")}
          </Button>
        </Stack>

        <Box sx={{ flex: 1, minHeight: 0, display: "flex", flexDirection: { xs: "column", md: "row" } }}>
          {/* Image and drawings */}
          <Stack sx={{ flex: 1, minHeight: { xs: 400, md: 0 }, p: 1.5, gap: 1 }}>
            {reference ? (
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center">
                {mode === "select" ? (
                  <>
                    <FormControl size="small" sx={{ minWidth: 150 }}>
                      <InputLabel id="drawing-kind">{t("cameras.drawing.kind")}</InputLabel>
                      <Select labelId="drawing-kind" label={t("cameras.drawing.kind")} value={kind} onChange={(event) => setKind(event.target.value as PlaceKind)} sx={{ minHeight: 44 }}>
                        {PLACE_KINDS.map((item) => (
                          <MenuItem key={item} value={item}>{t(`cameras.drawing.kinds.${item}`)}</MenuItem>
                        ))}
                      </Select>
                    </FormControl>
                    <Button variant="outlined" startIcon={<PentagonOutlinedIcon />} onClick={() => startDrawing("place")} disabled={drawings.places.length >= MAX_PLACES} sx={{ minHeight: 44 }}>
                      {t("cameras.drawing.addPlace")}
                    </Button>
                    <Button variant="outlined" startIcon={<ShowChartIcon />} onClick={() => startDrawing("line")} disabled={drawings.lines.length >= MAX_LINES} sx={{ minHeight: 44 }}>
                      {t("cameras.drawing.addLine")}
                    </Button>
                  </>
                ) : (
                  <>
                    <Typography sx={{ flex: 1, minWidth: 200 }}>
                      {mode === "place" ? t("cameras.drawing.drawPlaceHelp", { kind: t(`cameras.drawing.kinds.${kind}`) }) : t("cameras.drawing.drawLineHelp")}
                    </Typography>
                    <Button variant="contained" startIcon={<CheckIcon />} onClick={finishDraft} disabled={draft.length < (mode === "place" ? 3 : 2)} sx={{ minHeight: 44 }}>
                      {t("cameras.drawing.finish")}
                    </Button>
                    <Button variant="outlined" startIcon={<UndoIcon />} onClick={() => setDraft((points) => points.slice(0, -1))} disabled={!draft.length} sx={{ minHeight: 44 }}>
                      {t("cameras.drawing.undo")}
                    </Button>
                    <Button variant="text" onClick={() => startDrawing("select")} sx={{ minHeight: 44 }}>
                      {t("cameras.drawing.cancelDraw")}
                    </Button>
                  </>
                )}
              </Stack>
            ) : null}
            <Box sx={{ flex: 1, minHeight: 0, display: "grid", placeItems: "center", overflow: "hidden" }}>
              {!reference ? (
                <Stack spacing={2} alignItems="center" sx={{ maxWidth: 420, textAlign: "center", p: 2 }}>
                  <AddAPhotoOutlinedIcon color="primary" sx={{ fontSize: 48 }} aria-hidden />
                  <Typography>{t("cameras.drawing.needReference")}</Typography>
                  <Button variant="contained" startIcon={shoot.isPending ? <CircularProgress size={16} /> : <AddAPhotoOutlinedIcon />} onClick={() => shoot.mutate()} disabled={shoot.isPending} sx={{ minHeight: 44 }}>
                    {t("cameras.drawing.takeReference")}
                  </Button>
                  {shoot.isError ? <Alert severity="error">{errorText(shoot.error)}</Alert> : null}
                </Stack>
              ) : !pictureUrl ? (
                picture.isError ? <Alert severity="error">{t("cameras.drawing.referenceError")}</Alert> : <CircularProgress />
              ) : (
                <DrawingCanvas
                  ratio={reference.width / reference.height}
                  background={live ? <LiveUnderlay farmId={farmId} cameraId={current.id} /> : <Box component="img" src={pictureUrl} alt={t("cameras.drawing.referenceAlt")} sx={{ width: "100%", height: "100%", display: "block" }} />}
                  drawings={drawings}
                  zoneName={zoneName}
                  selection={selection}
                  mode={mode}
                  draft={draft}
                  onSelect={setSelection}
                  onAddPoint={addPoint}
                  onCloseDraft={finishDraft}
                  onMoveVertex={moveVertex}
                  seen={live ? analysis.objects : []}
                  flashes={live ? analysis.flashes : {}}
                  seenLabel={(object) =>
                    `${object.track_id !== null ? `#${object.track_id} ` : ""}${t(`cameras.drawing.seen.${object.kind}`)} ${Math.round(object.confidence * 100)} %`
                  }
                />
              )}
            </Box>
            {reference ? (
              <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                <Typography variant="body2" color="text.secondary">
                  {t("cameras.drawing.referenceTaken", { when: formatDateTime(reference.taken_at), width: reference.width, height: reference.height })}
                </Typography>
                <Button size="small" startIcon={shoot.isPending ? <CircularProgress size={14} /> : <AddAPhotoOutlinedIcon />} onClick={() => shoot.mutate()} disabled={shoot.isPending} sx={{ minHeight: 44 }}>
                  {t("cameras.drawing.retakeReference")}
                </Button>
                {shoot.isError ? <Alert severity="error" sx={{ py: 0 }}>{errorText(shoot.error)}</Alert> : null}
              </Stack>
            ) : null}
          </Stack>

          {/* The list and the selected drawing */}
          <Box sx={{ width: { xs: "100%", md: 380 }, maxHeight: { xs: "45vh", md: "none" }, overflowY: "auto", borderTop: { xs: 1, md: 0 }, borderLeft: { md: 1 }, borderColor: "divider", p: 2 }}>
            <Stack spacing={1.5}>
              {live ? (
                <>
                  <LiveAnalysisPanel
                    analysing={current.analysis_enabled}
                    state={analysis.state}
                    inferenceMs={analysis.inferenceMs}
                    seenCount={analysis.objects.length}
                    passages={analysis.passages.data}
                    loading={analysis.passages.isLoading}
                  />
                  <Divider />
                </>
              ) : null}
              {save.isError ? <Alert severity="error">{errorText(save.error)}</Alert> : null}
              {save.isSuccess && !dirty ? <Alert severity="success">{t("cameras.drawing.saved")}</Alert> : null}
              {found.length > 0 ? (
                <Alert severity="warning">
                  {t("cameras.drawing.fixFirst")}
                  <Box component="ul" sx={{ m: 0, mt: 0.5, pl: 2.5 }}>
                    {found.map((problem) => (
                      <li key={`${problem.item}-${problem.index}-${problem.code}`}>
                        <Box component="button" type="button" onClick={() => setSelection({ item: problem.item, index: problem.index })} sx={{ all: "unset", cursor: "pointer", textDecoration: "underline", minHeight: 32 }}>
                          {t(`cameras.drawing.${problem.item === "place" ? "placeLabel" : "lineLabel"}`, { name: itemName(problem.item, problem.index) })}
                        </Box>{" "}
                        : {t(`cameras.drawing.problems.${problem.code}`)}
                      </li>
                    ))}
                  </Box>
                </Alert>
              ) : null}
              <Typography variant="subtitle1" fontWeight={700}>{t("cameras.drawing.places", { count: drawings.places.length })}</Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {drawings.places.length === 0 ? <Typography variant="body2" color="text.secondary">{t("cameras.drawing.noPlaces")}</Typography> : null}
                {drawings.places.map((place, index) => (
                  <Chip key={`p-${index}`} label={place.name || "…"} color={problemsOf("place", index).length ? "warning" : selection?.item === "place" && selection.index === index ? "primary" : "default"} onClick={() => setSelection({ item: "place", index })} sx={{ minHeight: 36 }} />
                ))}
              </Stack>
              <Typography variant="subtitle1" fontWeight={700}>{t("cameras.drawing.lines", { count: drawings.lines.length })}</Typography>
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">
                {drawings.lines.length === 0 ? <Typography variant="body2" color="text.secondary">{t("cameras.drawing.noLines")}</Typography> : null}
                {drawings.lines.map((line, index) => (
                  <Chip key={`l-${index}`} label={line.name || "…"} color={problemsOf("line", index).length ? "warning" : selection?.item === "line" && selection.index === index ? "primary" : "default"} onClick={() => setSelection({ item: "line", index })} sx={{ minHeight: 36 }} />
                ))}
              </Stack>
              <Divider />

              {selectedPlace && selection ? (
                <Stack spacing={1.5}>
                  <TextField label={t("cameras.drawing.name")} value={selectedPlace.name} onChange={(event) => updatePlace(selection.index, { name: event.target.value })} inputProps={{ maxLength: 80 }} />
                  <FormControl>
                    <InputLabel id="place-kind">{t("cameras.drawing.kind")}</InputLabel>
                    <Select labelId="place-kind" label={t("cameras.drawing.kind")} value={selectedPlace.kind} onChange={(event) => updatePlace(selection.index, { kind: event.target.value as PlaceKind })}>
                      {PLACE_KINDS.map((item) => (
                        <MenuItem key={item} value={item}>{t(`cameras.drawing.kinds.${item}`)}</MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                  <FormControl>
                    <InputLabel id="place-zone">{t("cameras.drawing.farmZone")}</InputLabel>
                    <Select labelId="place-zone" label={t("cameras.drawing.farmZone")} value={selectedPlace.farm_zone_id ?? ""} onChange={(event) => updatePlace(selection.index, { farm_zone_id: event.target.value || null, owner: event.target.value ? selectedPlace.owner : false })}>
                      <MenuItem value="">{t("cameras.drawing.noZone")}</MenuItem>
                      {zoneOptions()}
                    </Select>
                  </FormControl>
                  <FormControlLabel control={<Switch checked={selectedPlace.owner} disabled={!selectedPlace.farm_zone_id} onChange={(event) => updatePlace(selection.index, { owner: event.target.checked })} />} label={t("cameras.drawing.owner")} sx={{ minHeight: 44 }} />
                  <FormGroup>
                    {RULES.map((rule) => (
                      <FormControlLabel key={rule} control={<Checkbox checked={selectedPlace.rules[rule]} onChange={(event) => updatePlace(selection.index, { rules: { ...selectedPlace.rules, [rule]: event.target.checked } })} />} label={t(`cameras.drawing.rules.${rule}`)} sx={{ minHeight: 44 }} />
                    ))}
                  </FormGroup>
                  {problemText("place", selection.index) ? <Alert severity="warning">{problemText("place", selection.index)}</Alert> : null}
                  <Typography variant="body2" color="text.secondary">{t("cameras.drawing.movePoints")}</Typography>
                  <Button color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} onClick={removeSelected} sx={{ minHeight: 44 }}>
                    {t("cameras.drawing.removePlace")}
                  </Button>
                </Stack>
              ) : null}

              {selectedLine && selection ? (
                <Stack spacing={1.5}>
                  <TextField label={t("cameras.drawing.name")} value={selectedLine.name} onChange={(event) => updateLine(selection.index, { name: event.target.value })} inputProps={{ maxLength: 80 }} />
                  {tooFewZones ? (
                    <Alert
                      severity="info"
                      action={
                        <Button component={RouterLink} to={`/farms/${farmId}`} color="inherit" size="small" sx={{ minHeight: 44 }}>
                          {t("cameras.drawing.openFarm")}
                        </Button>
                      }
                    >
                      {t("cameras.drawing.needTwoZones")}
                    </Alert>
                  ) : null}
                  <FormControl>
                    <InputLabel id="line-a">{t("cameras.drawing.zoneA")}</InputLabel>
                    <Select labelId="line-a" label={t("cameras.drawing.zoneA")} value={selectedLine.zone_a_id} onChange={(event) => updateLine(selection.index, { zone_a_id: event.target.value })}>
                      {zoneOptions(selectedLine.zone_b_id)}
                    </Select>
                  </FormControl>
                  <FormControl>
                    <InputLabel id="line-b">{t("cameras.drawing.zoneB")}</InputLabel>
                    <Select labelId="line-b" label={t("cameras.drawing.zoneB")} value={selectedLine.zone_b_id} onChange={(event) => updateLine(selection.index, { zone_b_id: event.target.value })}>
                      {zoneOptions(selectedLine.zone_a_id)}
                    </Select>
                  </FormControl>
                  <Typography variant="body2">
                    {t("cameras.drawing.direction", { a: zoneName(selectedLine.zone_a_id), b: zoneName(selectedLine.zone_b_id) })}
                  </Typography>
                  <Button variant="outlined" startIcon={<SwapVertIcon />} onClick={() => updateLine(selection.index, flipSide(selectedLine))} sx={{ minHeight: 44 }}>
                    {t("cameras.drawing.flip")}
                  </Button>
                  <Typography variant="body2" fontWeight={600}>{t("cameras.drawing.counted")}</Typography>
                  <FormGroup row>
                    {COUNTED.map((animal) => (
                      <FormControlLabel
                        key={animal}
                        control={
                          <Checkbox
                            checked={selectedLine.counts.includes(animal)}
                            onChange={(event) =>
                              updateLine(selection.index, {
                                counts: event.target.checked ? [...selectedLine.counts, animal].sort() : selectedLine.counts.filter((item) => item !== animal),
                              })
                            }
                          />
                        }
                        label={t(`cameras.drawing.animals.${animal}`)}
                        sx={{ minHeight: 44 }}
                      />
                    ))}
                  </FormGroup>
                  {problemText("line", selection.index) ? <Alert severity="warning">{problemText("line", selection.index)}</Alert> : null}
                  {notes.some((note) => note.index === selection.index) ? <Alert severity="info">{t("cameras.drawing.nearEdge")}</Alert> : null}
                  <Typography variant="body2" color="text.secondary">{t("cameras.drawing.movePoints")}</Typography>
                  <Button color="error" variant="outlined" startIcon={<DeleteOutlineIcon />} onClick={removeSelected} sx={{ minHeight: 44 }}>
                    {t("cameras.drawing.removeLine")}
                  </Button>
                </Stack>
              ) : null}
              {!selection && reference ? <Typography variant="body2" color="text.secondary">{t("cameras.drawing.selectHelp")}</Typography> : null}
            </Stack>
          </Box>
        </Box>
      </Stack>
      <ConfirmDialog
        open={confirmClose}
        title={t("cameras.drawing.leaveTitle")}
        message={t("cameras.drawing.leaveText")}
        confirmLabel={t("cameras.drawing.leave")}
        cancelLabel={t("cameras.drawing.stay")}
        destructive
        onConfirm={onClose}
        onClose={() => setConfirmClose(false)}
      />
    </Dialog>
  );
}
