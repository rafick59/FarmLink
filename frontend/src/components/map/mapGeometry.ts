import type { PolygonGeometry } from "../../types/operations";

export function geometryToPoints(boundary: PolygonGeometry): [number, number][] {
  return boundary.coordinates[0].slice(0, -1).map(([longitude, latitude]) => [longitude, latitude] as [number, number]);
}
