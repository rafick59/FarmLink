type Point = [number, number];

const EPSILON = 1e-10;

function orientation(a: Point, b: Point, c: Point): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function pointOnSegment(point: Point, start: Point, end: Point): boolean {
  return (
    Math.abs(orientation(start, end, point)) <= EPSILON &&
    point[0] >= Math.min(start[0], end[0]) - EPSILON &&
    point[0] <= Math.max(start[0], end[0]) + EPSILON &&
    point[1] >= Math.min(start[1], end[1]) - EPSILON &&
    point[1] <= Math.max(start[1], end[1]) + EPSILON
  );
}

function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  return (
    ((abC > EPSILON && abD < -EPSILON) || (abC < -EPSILON && abD > EPSILON)) &&
    ((cdA > EPSILON && cdB < -EPSILON) || (cdA < -EPSILON && cdB > EPSILON))
  );
}

function segmentsTouchOrCross(a: Point, b: Point, c: Point, d: Point): boolean {
  return (
    segmentsCross(a, b, c, d) ||
    pointOnSegment(a, c, d) ||
    pointOnSegment(b, c, d) ||
    pointOnSegment(c, a, b) ||
    pointOnSegment(d, a, b)
  );
}

function edges(points: Point[]): Array<[Point, Point]> {
  return points.map((point, index) => [point, points[(index + 1) % points.length]]);
}

function hasSelfIntersection(points: Point[]): boolean {
  const polygonEdges = edges(points);
  return polygonEdges.some(([start, end], firstIndex) =>
    polygonEdges.some(([otherStart, otherEnd], secondIndex) => {
      if (secondIndex <= firstIndex) return false;
      const adjacent =
        secondIndex === firstIndex + 1 ||
        (firstIndex === 0 && secondIndex === polygonEdges.length - 1);
      return !adjacent && segmentsTouchOrCross(start, end, otherStart, otherEnd);
    }),
  );
}

function pointInPolygon(point: Point, polygon: Point[], includeBoundary: boolean): boolean {
  if (edges(polygon).some(([start, end]) => pointOnSegment(point, start, end))) {
    return includeBoundary;
  }
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index++) {
    const [x, y] = polygon[index];
    const [previousX, previousY] = polygon[previous];
    const crosses =
      (y > point[1]) !== (previousY > point[1]) &&
      point[0] < ((previousX - x) * (point[1] - y)) / (previousY - y) + x;
    if (crosses) inside = !inside;
  }
  return inside;
}

/** Erreur de tracé sous forme de code : le texte est traduit par l'écran qui l'affiche. */
export type DrawingError =
  | { code: "farmSelfIntersection" }
  | { code: "zoneSelfIntersection" | "zoneOutsideFarm" | "zoneCrossesFarm"; zoneIndex: number }
  | { code: "zonesOverlap"; zoneIndex: number; otherIndex: number };

export function validateFarmDrawing(
  farmPoints: Point[],
  zones: Array<{ name: string; points: Point[] }>,
): DrawingError | null {
  if (hasSelfIntersection(farmPoints)) {
    return { code: "farmSelfIntersection" };
  }
  for (let index = 0; index < zones.length; index += 1) {
    const zone = zones[index];
    if (hasSelfIntersection(zone.points)) {
      return { code: "zoneSelfIntersection", zoneIndex: index };
    }
    if (!zone.points.every((point) => pointInPolygon(point, farmPoints, true))) {
      return { code: "zoneOutsideFarm", zoneIndex: index };
    }
    const crossesFarmEdge = edges(zone.points).some(([start, end]) =>
      edges(farmPoints).some(([farmStart, farmEnd]) =>
        segmentsCross(start, end, farmStart, farmEnd),
      ),
    );
    if (crossesFarmEdge) {
      return { code: "zoneCrossesFarm", zoneIndex: index };
    }
  }
  for (let first = 0; first < zones.length; first += 1) {
    for (let second = first + 1; second < zones.length; second += 1) {
      const firstZone = zones[first];
      const secondZone = zones[second];
      const edgesOverlap = edges(firstZone.points).some(([start, end]) =>
        edges(secondZone.points).some(([otherStart, otherEnd]) =>
          segmentsCross(start, end, otherStart, otherEnd),
        ),
      );
      const contained =
        pointInPolygon(firstZone.points[0], secondZone.points, false) ||
        pointInPolygon(secondZone.points[0], firstZone.points, false);
      if (edgesOverlap || contained) {
        return { code: "zonesOverlap", zoneIndex: first, otherIndex: second };
      }
    }
  }
  return null;
}
