/**
 * The background image's setting on the map, as the screen handles it: the map positions
 * ([longitude, latitude]) of the image's 4 corners. The server keeps 4 point pairs.
 */

import type { MapBackgroundCalibration } from "../../api/mapBackgroundApi";
import { applyHomography, homography, imageCorners, isConvex, type Point } from "./homography";

export type Corners = Point[]; // [lon, lat] × 4: top-left, top-right, bottom-right, bottom-left
export type Bounds = { west: number; south: number; east: number; north: number };

const METERS_PER_DEGREE = 111_320;

export function boundsOf(ring: Point[]): Bounds {
  const lons = ring.map(([lon]) => lon);
  const lats = ring.map(([, lat]) => lat);
  return { west: Math.min(...lons), south: Math.min(...lats), east: Math.max(...lons), north: Math.max(...lats) };
}

/**
 * A first placement: the image, upright and keeping its proportions, fitted in the farm's
 * outline — centred on the photo's GPS position when the drone gave one.
 */
export function initialCorners(width: number, height: number, farm: Bounds, gps?: { lat: number; lon: number } | null): Corners {
  const centerLat = gps?.lat ?? (farm.south + farm.north) / 2;
  const centerLon = gps?.lon ?? (farm.west + farm.east) / 2;
  const lonScale = Math.cos((centerLat * Math.PI) / 180) || 1;
  const farmWidthM = Math.max((farm.east - farm.west) * METERS_PER_DEGREE * lonScale, 50);
  const farmHeightM = Math.max((farm.north - farm.south) * METERS_PER_DEGREE, 50);
  const ratio = width / height;
  let widthM = farmWidthM;
  let heightM = widthM / ratio;
  if (heightM > farmHeightM) {
    heightM = farmHeightM;
    widthM = heightM * ratio;
  }
  const halfLon = widthM / 2 / (METERS_PER_DEGREE * lonScale);
  const halfLat = heightM / 2 / METERS_PER_DEGREE;
  return [
    [centerLon - halfLon, centerLat + halfLat],
    [centerLon + halfLon, centerLat + halfLat],
    [centerLon + halfLon, centerLat - halfLat],
    [centerLon - halfLon, centerLat - halfLat],
  ];
}

/** The corners from a saved setting (its 4 points need not be the corners). */
export function cornersOf(calibration: MapBackgroundCalibration, width: number, height: number): Corners {
  const h = homography(
    calibration.points.map((point) => point.image),
    calibration.points.map((point) => point.map),
  );
  return imageCorners(width, height).map((corner) => applyHomography(h, corner));
}

export function calibrationOf(corners: Corners, width: number, height: number, opacity: number): MapBackgroundCalibration {
  return {
    points: imageCorners(width, height).map((image, index) => ({ image, map: corners[index] })),
    opacity: Math.round(opacity * 100) / 100,
  };
}

/**
 * True when the 4 corners still make an image that can be drawn and saved: no crossing,
 * no three in a line, and not mirrored (top-left → top-right → bottom-right turns clockwise
 * on the map, as the server checks).
 */
export function drawable(corners: Corners): boolean {
  if (!isConvex(corners)) return false;
  const [a, b, c] = corners;
  return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 0;
}
