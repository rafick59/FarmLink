import type { Corners } from "./calibration";

/**
 * What can sit under the farm map. Only « image » exists today (a plan or a drone photo set
 * on the map by 4 points). « tiles » is kept for later: pre-cut tiles (gdal2tiles, MBTiles)
 * served by nginx will be a new branch of MapBackgroundView, without touching the map.
 */
export type MapBackground =
  | { type: "image"; url: string; width: number; height: number; corners: Corners; opacity: number }
  | { type: "tiles"; urlTemplate: string; minZoom: number; maxZoom: number };
