/**
 * The drawings on a camera's image, as the editor handles them. Coordinates are proportions
 * of the image: [x (0 left → 1 right), y (0 top → 1 bottom)]. Same rules as the server.
 */

import type { CameraLine, CameraPlace, ImagePoint, PlaceKind, PlaceRules } from "../../../api/camerasApi";

export const MAX_PLACES = 20;
export const MAX_LINES = 10;
export const MAX_PLACE_POINTS = 30;
export const MAX_LINE_POINTS = 10;
export const MIN_PLACE_AREA = 0.0005;
const EDGE = 0.04; // the arrow and its labels stay this far from the image's edges
export const PLACE_KINDS: PlaceKind[] = ["auge", "abreuvoir", "repos", "couloir", "interdite", "zone"];

export type Drawings = { places: CameraPlace[]; lines: CameraLine[] };
/** Not blocking, but worth a look (a line close to an edge: one of its sides may be unseen). */
export type Warning = { item: "line"; index: number; code: "nearEdge" };
export const NEAR_EDGE = 0.05;
export type Problem = { item: "place" | "line"; index: number; code: ProblemCode };
export type ProblemCode =
  | "name"
  | "duplicateName"
  | "fewPoints"
  | "crossing"
  | "tooSmall"
  | "zones"
  | "sameZones"
  | "counts"
  | "ownerZone";

export const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const roundPoint = ([x, y]: ImagePoint): ImagePoint => [Number(clamp01(x).toFixed(6)), Number(clamp01(y).toFixed(6))];

/** The rules a new place starts with, by kind (the owner can change them). */
export function defaultRules(kind: PlaceKind): PlaceRules {
  return {
    human_alert: kind === "interdite",
    animal_alert: kind === "interdite",
    dog_alert: kind !== "couloir",
    track_time: kind === "auge" || kind === "abreuvoir" || kind === "repos" || kind === "zone",
  };
}

export function newPlace(kind: PlaceKind, polygon: ImagePoint[], name: string): CameraPlace {
  return { name, kind, polygon, farm_zone_id: null, owner: false, rules: defaultRules(kind) };
}

export function newLine(points: ImagePoint[], name: string): CameraLine {
  return { name, zone_a_id: "", zone_b_id: "", image: { points, a_side: "left" }, counts: ["chevre", "mouton", "vache"] };
}

const cross = (o: ImagePoint, a: ImagePoint, b: ImagePoint) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function segmentsCross(p1: ImagePoint, p2: ImagePoint, q1: ImagePoint, q2: ImagePoint): boolean {
  const d1 = cross(q1, q2, p1);
  const d2 = cross(q1, q2, p2);
  const d3 = cross(p1, p2, q1);
  const d4 = cross(p1, p2, q2);
  return d1 > 0 !== d2 > 0 && d3 > 0 !== d4 > 0 && ![d1, d2, d3, d4].includes(0);
}

export function polygonArea(points: ImagePoint[]): number {
  return Math.abs(points.reduce((sum, point, index) => sum + cross([0, 0], point, points[(index + 1) % points.length]), 0)) / 2;
}

/** A polygon whose sides never cross each other. */
export function isSimple(points: ImagePoint[]): boolean {
  const edges = points.map((point, index) => [point, points[(index + 1) % points.length]] as const);
  const last = edges.length - 1;
  for (let i = 0; i < edges.length; i += 1) {
    for (let j = i + 2; j < edges.length; j += 1) {
      if (i === 0 && j === last) continue; // neighbours: they share a point
      if (segmentsCross(edges[i][0], edges[i][1], edges[j][0], edges[j][1])) return false;
    }
  }
  return true;
}

const distinctCount = (points: ImagePoint[]) => new Set(points.map(([x, y]) => `${x},${y}`)).size;

/** What prevents saving, item by item (empty: it can be saved). */
export function problems({ places, lines }: Drawings): Problem[] {
  const found: Problem[] = [];
  const names = (items: { name: string }[]) => items.map((item) => item.name.trim().toLowerCase());
  const placeNames = names(places);
  places.forEach((place, index) => {
    if (!place.name.trim()) found.push({ item: "place", index, code: "name" });
    else if (placeNames.indexOf(placeNames[index]) !== index) found.push({ item: "place", index, code: "duplicateName" });
    if (place.polygon.length < 3 || distinctCount(place.polygon) !== place.polygon.length) found.push({ item: "place", index, code: "fewPoints" });
    else if (!isSimple(place.polygon)) found.push({ item: "place", index, code: "crossing" });
    else if (polygonArea(place.polygon) < MIN_PLACE_AREA) found.push({ item: "place", index, code: "tooSmall" });
    if (place.owner && !place.farm_zone_id) found.push({ item: "place", index, code: "ownerZone" });
  });
  const lineNames = names(lines);
  lines.forEach((line, index) => {
    if (!line.name.trim()) found.push({ item: "line", index, code: "name" });
    else if (lineNames.indexOf(lineNames[index]) !== index) found.push({ item: "line", index, code: "duplicateName" });
    if (distinctCount(line.image.points) < 2) found.push({ item: "line", index, code: "fewPoints" });
    if (!line.zone_a_id || !line.zone_b_id) found.push({ item: "line", index, code: "zones" });
    else if (line.zone_a_id === line.zone_b_id) found.push({ item: "line", index, code: "sameZones" });
    if (line.counts.length === 0) found.push({ item: "line", index, code: "counts" });
  });
  return found;
}

/**
 * Where to draw the direction arrow of a line, in proportions: from zone A's side to zone B's
 * side, across the middle of the line. « left » is judged looking from the first point to
 * the last, on the image (y goes down): the left of a line drawn to the right is above it.
 */
export function directionArrow(line: CameraLine, length = 0.06): { from: ImagePoint; to: ImagePoint; aLabel: ImagePoint; bLabel: ImagePoint } {
  const points = line.image.points;
  const middle = Math.max(0, Math.floor((points.length - 1) / 2));
  const start = points[middle];
  const end = points[Math.min(middle + 1, points.length - 1)];
  const center: ImagePoint = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const norm = Math.hypot(dx, dy) || 1;
  const left: ImagePoint = [dy / norm, -dx / norm]; // y down: the left of « to the right » is up
  const towardsA: ImagePoint = line.image.a_side === "left" ? left : [-left[0], -left[1]];
  // Kept inside the image (a line drawn along an edge would push its label out of sight).
  const inside = (value: number) => Math.min(1 - EDGE, Math.max(EDGE, value));
  const at = (factor: number): ImagePoint => [inside(center[0] + towardsA[0] * length * factor), inside(center[1] + towardsA[1] * length * factor)];
  return { from: at(1), to: at(-1), aLabel: at(1.6), bLabel: at(-1.6) };
}

/** The side of the line a point is on, as the processor will judge it. */
export function sideOf(line: CameraLine, point: ImagePoint): "left" | "right" {
  const [a, b] = [line.image.points[0], line.image.points[line.image.points.length - 1]];
  return cross(a, b, point) < 0 ? "left" : "right";
}

export const flipSide = (line: CameraLine): CameraLine => ({ ...line, image: { ...line.image, a_side: line.image.a_side === "left" ? "right" : "left" } });

/** The next free default name (« Auge 2 », « Ligne 3 »…). */
export function nextName(base: string, taken: string[]): string {
  const used = new Set(taken.map((name) => name.trim().toLowerCase()));
  for (let index = 1; ; index += 1) {
    const candidate = index === 1 ? base : `${base} ${index}`;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

export function warnings({ lines }: Drawings): Warning[] {
  const near = ([x, y]: ImagePoint) => x < NEAR_EDGE || x > 1 - NEAR_EDGE || y < NEAR_EDGE || y > 1 - NEAR_EDGE;
  return lines.flatMap((line, index) => (line.image.points.some(near) ? [{ item: "line" as const, index, code: "nearEdge" as const }] : []));
}

export const sameDrawings = (a: Drawings, b: Drawings) => JSON.stringify(a) === JSON.stringify(b);
