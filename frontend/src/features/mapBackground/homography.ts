/**
 * Homography: the plane of an image onto another plane (the map, the screen), from 4 point
 * pairs. It absorbs a slight perspective, which a plain rotation + scale cannot.
 */

export type Point = [number, number];
/** Row-major 3 × 3 matrix, h[8] = 1. */
export type Homography = number[];

function solve(matrix: number[][], values: number[]): number[] {
  const size = values.length;
  const rows = matrix.map((row, index) => [...row, values[index]]);
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    }
    if (Math.abs(rows[pivot][column]) < 1e-12) throw new Error("degenerate");
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = rows[row][column] / rows[column][column];
      for (let index = column; index <= size; index += 1) rows[row][index] -= factor * rows[column][index];
    }
  }
  return rows.map((row, index) => row[size] / row[index]);
}

/** H with target ~ H · source (throws when three points are in a line). */
export function homography(source: Point[], target: Point[]): Homography {
  const matrix: number[][] = [];
  const values: number[] = [];
  source.forEach(([x, y], index) => {
    const [u, v] = target[index];
    matrix.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    values.push(u);
    matrix.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    values.push(v);
  });
  return [...solve(matrix, values), 1];
}

export function applyHomography(h: Homography, [x, y]: Point): Point {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

/** The image's 4 corners, in order: top-left, top-right, bottom-right, bottom-left. */
export function imageCorners(width: number, height: number): Point[] {
  return [
    [0, 0],
    [width, 0],
    [width, height],
    [0, height],
  ];
}

/**
 * The CSS transform that draws an image of this size (placed at 0,0 with transform-origin
 * 0 0) with its corners on these 4 screen points.
 */
export function cssMatrix3d(width: number, height: number, corners: Point[]): string {
  const h = homography(imageCorners(width, height), corners);
  // CSS matrix3d is column-major: the homography's 3rd row goes into the 4th row.
  const values = [h[0], h[3], 0, h[6], h[1], h[4], 0, h[7], 0, 0, 1, 0, h[2], h[5], 0, h[8]];
  return `matrix3d(${values.map((value) => Number(value.toFixed(12))).join(",")})`;
}

/** Four points in order forming a shape without crossing (and no three in a line). */
export function isConvex(points: Point[]): boolean {
  const turns = points.map((point, index) => {
    const next = points[(index + 1) % 4];
    const after = points[(index + 2) % 4];
    return (next[0] - point[0]) * (after[1] - next[1]) - (next[1] - point[1]) * (after[0] - next[0]);
  });
  return turns.every((turn) => turn > 0) || turns.every((turn) => turn < 0);
}
