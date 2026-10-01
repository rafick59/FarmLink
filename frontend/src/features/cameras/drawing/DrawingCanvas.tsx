import { Box, useTheme } from "@mui/material";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { CameraLine, CameraPlace, ImagePoint, PlaceKind, SeenObject, VisionKind } from "../../../api/camerasApi";
import { directionArrow, roundPoint, type Drawings } from "./drawingModel";
import type { Flashes } from "./useLiveAnalysis";

export type Selection = { item: "place" | "line"; index: number } | null;
export type Mode = "select" | "place" | "line";

const HANDLE = 9; // visible radius, px
const HIT = 22; // touch radius, px (44 px target)
const STEP = 1; // px per arrow key
const BIG_STEP = 10; // with Shift

type Props = {
  ratio: number; // width / height of the camera image
  background: ReactNode; // the reference image, or the live video
  drawings: Drawings;
  zoneName: (id: string | null | undefined) => string;
  selection: Selection;
  mode: Mode;
  draft: ImagePoint[];
  onSelect: (selection: Selection) => void;
  onAddPoint: (point: ImagePoint) => void;
  onCloseDraft: () => void;
  onMoveVertex: (item: "place" | "line", index: number, vertex: number, point: ImagePoint) => void;
  /** Live analysis: what the processor sees now, and the lines just crossed. */
  seen?: SeenObject[];
  flashes?: Flashes;
  seenLabel?: (object: SeenObject) => string;
};

/**
 * The camera image with its drawings over it (SVG in screen pixels, proportions inside).
 * Tap to add points while drawing; drag a point of the selected drawing to move it;
 * a focused point moves with the arrow keys (Shift = 10 px).
 */
export function DrawingCanvas(props: Props) {
  const { ratio, background, drawings, zoneName, selection, mode, draft, onSelect, onAddPoint, onCloseDraft, onMoveVertex, seen = [], flashes = {}, seenLabel } = props;
  const { t } = useTranslation();
  const theme = useTheme();
  const frame = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const dragging = useRef<{ item: "place" | "line"; index: number; vertex: number } | null>(null);

  // The image keeps its proportions inside the space it is given.
  useEffect(() => {
    const element = frame.current?.parentElement;
    if (!element) return undefined;
    const fit = () => {
      const width = Math.min(element.clientWidth, element.clientHeight * ratio);
      setSize({ width, height: width / ratio });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ratio]);

  const kindColour: Record<PlaceKind, string> = {
    auge: theme.palette.warning.main,
    abreuvoir: theme.palette.info.main,
    repos: theme.palette.secondary.main,
    couloir: theme.palette.primary.light,
    interdite: theme.palette.error.main,
    zone: theme.palette.success.main,
  };
  const lineColour = theme.palette.error.dark;
  // A crossing blinks the line: green for an entry, orange for an exit.
  const flashColour = { entree: theme.palette.success.main, sortie: theme.palette.warning.main };
  const seenColour = (kind: VisionKind) =>
    kind === "humain" ? theme.palette.info.main : kind === "chien" || kind === "vehicule" ? theme.palette.secondary.main : theme.palette.success.main;
  const px = ([x, y]: ImagePoint) => [x * size.width, y * size.height] as const;
  const toImage = (event: PointerEvent): ImagePoint => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return [0, 0];
    return roundPoint([(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height]);
  };

  const onBackground = (event: PointerEvent<SVGRectElement>) => {
    if (mode === "select") onSelect(null);
    else onAddPoint(toImage(event));
  };
  const onMove = (event: PointerEvent<SVGSVGElement>) => {
    if (dragging.current) {
      const { item, index, vertex } = dragging.current;
      onMoveVertex(item, index, vertex, toImage(event));
    }
  };
  const stopDrag = () => {
    dragging.current = null;
  };
  const onKey = (item: "place" | "line", index: number, vertex: number, point: ImagePoint) => (event: KeyboardEvent) => {
    const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!delta || !size.width) return;
    event.preventDefault();
    const step = event.shiftKey ? BIG_STEP : STEP;
    onMoveVertex(item, index, vertex, roundPoint([point[0] + (delta[0] * step) / size.width, point[1] + (delta[1] * step) / size.height]));
  };

  const handles = (item: "place" | "line", index: number, points: ImagePoint[], colour: string) =>
    points.map((point, vertex) => {
      const [x, y] = px(point);
      return (
        <g key={`${item}-${index}-${vertex}`}>
          <circle cx={x} cy={y} r={HANDLE} fill={theme.palette.background.paper} stroke={colour} strokeWidth={3} pointerEvents="none" />
          <circle
            cx={x}
            cy={y}
            r={HIT}
            fill="transparent"
            tabIndex={0}
            role="slider"
            aria-label={t("cameras.drawing.point", { number: vertex + 1 })}
            style={{ cursor: "grab", outline: "none", touchAction: "none" }}
            onPointerDown={(event) => {
              event.stopPropagation();
              (event.currentTarget.ownerSVGElement ?? event.currentTarget).setPointerCapture?.(event.pointerId);
              dragging.current = { item, index, vertex };
            }}
            onKeyDown={onKey(item, index, vertex, point)}
          />
        </g>
      );
    });

  const placeShape = (place: CameraPlace, index: number) => {
    const selected = selection?.item === "place" && selection.index === index;
    const colour = kindColour[place.kind];
    const points = place.polygon.map((point) => px(point).join(",")).join(" ");
    const [cx, cy] = px([
      place.polygon.reduce((sum, [x]) => sum + x, 0) / place.polygon.length,
      place.polygon.reduce((sum, [, y]) => sum + y, 0) / place.polygon.length,
    ]);
    return (
      <g key={`place-${index}`}>
        <polygon
          points={points}
          fill={colour}
          fillOpacity={selected ? 0.35 : 0.22}
          stroke={colour}
          strokeWidth={selected ? 4 : 2.5}
          strokeDasharray={place.kind === "interdite" ? "8 5" : undefined}
          style={{ cursor: mode === "select" ? "pointer" : "crosshair" }}
          onPointerDown={(event) => {
            if (mode !== "select") return;
            event.stopPropagation();
            onSelect({ item: "place", index });
          }}
        />
        <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle" fontSize={14} fontWeight={700} fill={theme.palette.common.white} stroke={theme.palette.common.black} strokeWidth={3} paintOrder="stroke" pointerEvents="none">
          {place.name}
        </text>
        {selected ? handles("place", index, place.polygon, colour) : null}
      </g>
    );
  };

  const lineShape = (line: CameraLine, index: number) => {
    const selected = selection?.item === "line" && selection.index === index;
    const flash = line.id ? flashes[line.id] : undefined;
    const colour = flash ? flashColour[flash] : lineColour;
    const points = line.image.points.map((point) => px(point).join(",")).join(" ");
    const arrow = directionArrow(line, 0.07);
    const [fx, fy] = px(arrow.from);
    const [tx, ty] = px(arrow.to);
    const label = (at: ImagePoint, text: string) => {
      const [x, y] = px(at);
      return (
        <g pointerEvents="none">
          <rect x={x - 12} y={y - 11} width={24} height={22} rx={5} fill={theme.palette.background.paper} stroke={lineColour} />
          <text x={x} y={y + 1} textAnchor="middle" dominantBaseline="middle" fontSize={13} fontWeight={700} fill={lineColour}>{text}</text>
        </g>
      );
    };
    return (
      <g key={`line-${index}`}>
        <polyline points={points} fill="none" stroke={theme.palette.common.white} strokeWidth={selected ? 9 : 7} strokeLinecap="round" pointerEvents="none" />
        <polyline
          points={points}
          fill="none"
          stroke={colour}
          strokeWidth={flash ? 9 : selected ? 5 : 4}
          strokeLinecap="round"
          style={{ cursor: mode === "select" ? "pointer" : "crosshair" }}
          onPointerDown={(event) => {
            if (mode !== "select") return;
            event.stopPropagation();
            onSelect({ item: "line", index });
          }}
        />
        <line x1={fx} y1={fy} x2={tx} y2={ty} stroke={lineColour} strokeWidth={3} markerEnd="url(#drawing-arrow)" pointerEvents="none" />
        {label(arrow.aLabel, "A")}
        {label(arrow.bLabel, "B")}
        <title>{`${line.name} : ${zoneName(line.zone_a_id)} → ${zoneName(line.zone_b_id)}`}</title>
        {selected ? handles("line", index, line.image.points, lineColour) : null}
      </g>
    );
  };

  const draftColour = theme.palette.primary.main;
  return (
    <Box ref={frame} sx={{ position: "relative", width: size.width, height: size.height, mx: "auto", touchAction: "none", userSelect: "none" }}>
      <Box sx={{ position: "absolute", inset: 0 }}>{background}</Box>
      <svg
        width={size.width}
        height={size.height}
        style={{ position: "absolute", inset: 0, touchAction: "none" }}
        onPointerMove={onMove}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
        role="img"
        aria-label={t("cameras.drawing.canvasLabel")}
      >
        <defs>
          <marker id="drawing-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M0,0 L10,5 L0,10 z" fill={lineColour} />
          </marker>
        </defs>
        <rect width={size.width} height={size.height} fill="transparent" style={{ cursor: mode === "select" ? "default" : "crosshair" }} onPointerDown={onBackground} />
        {drawings.places.map(placeShape)}
        {drawings.lines.map(lineShape)}
        {seen.map((object, index) => {
          const [x1, y1] = px([object.box[0], object.box[1]]);
          const [x2, y2] = px([object.box[2], object.box[3]]);
          const [fx, fy] = px(object.foot);
          const colour = object.cut ? theme.palette.grey[500] : seenColour(object.kind);
          const label = seenLabel ? seenLabel(object) : object.kind;
          return (
            <g key={`seen-${object.track_id ?? "x"}-${index}`} pointerEvents="none">
              <rect x={x1} y={y1} width={Math.max(x2 - x1, 1)} height={Math.max(y2 - y1, 1)} fill="none" stroke={colour} strokeWidth={2.5} strokeDasharray={object.cut ? "6 4" : undefined} />
              <rect x={x1} y={Math.max(y1 - 20, 0)} width={Math.max(label.length * 7.2 + 10, 40)} height={19} fill={colour} />
              <text x={x1 + 5} y={Math.max(y1 - 20, 0) + 14} fontSize={12} fontWeight={700} fill={theme.palette.common.white}>{label}</text>
              {object.cut ? null : <circle cx={fx} cy={fy} r={6} fill={colour} stroke={theme.palette.common.white} strokeWidth={2} />}
            </g>
          );
        })}
        {draft.length ? (
          <g>
            <polyline
              points={[...draft, ...(mode === "place" && draft.length > 2 ? [draft[0]] : [])].map((point) => px(point).join(",")).join(" ")}
              fill={mode === "place" ? draftColour : "none"}
              fillOpacity={0.15}
              stroke={draftColour}
              strokeWidth={3}
              strokeDasharray="6 4"
              pointerEvents="none"
            />
            {draft.map((point, vertex) => {
              const [x, y] = px(point);
              const closes = mode === "place" && vertex === 0 && draft.length >= 3;
              return (
                <circle
                  key={vertex}
                  cx={x}
                  cy={y}
                  r={closes ? 13 : 7}
                  fill={closes ? draftColour : theme.palette.background.paper}
                  stroke={draftColour}
                  strokeWidth={3}
                  style={{ cursor: closes ? "pointer" : "default" }}
                  onPointerDown={(event) => {
                    if (!closes) return;
                    event.stopPropagation();
                    onCloseDraft(); // touching the first point closes the place
                  }}
                />
              );
            })}
          </g>
        ) : null}
      </svg>
    </Box>
  );
}
