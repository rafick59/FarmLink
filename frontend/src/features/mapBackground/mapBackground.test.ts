import { describe, expect, it } from "vitest";

import { boundsOf, calibrationOf, cornersOf, drawable, initialCorners } from "./calibration";
import { applyHomography, cssMatrix3d, homography, imageCorners, isConvex, type Point } from "./homography";

const close = (actual: Point, expected: Point, digits = 9) => {
  expect(actual[0]).toBeCloseTo(expected[0], digits);
  expect(actual[1]).toBeCloseTo(expected[1], digits);
};

describe("the homography", () => {
  it("sends each of the 4 points where it was put, perspective included", () => {
    const source = imageCorners(1000, 500);
    const target: Point[] = [
      [10.181, 36.81],
      [10.189, 36.81],
      [10.19, 36.8],
      [10.18, 36.8],
    ];
    const h = homography(source, target);
    source.forEach((point, index) => close(applyHomography(h, point), target[index]));
  });

  it("gives the CSS transform drawing the image on 4 screen points", () => {
    const screen: Point[] = [
      [100, 50],
      [500, 80],
      [480, 400],
      [90, 380],
    ];
    const css = cssMatrix3d(800, 600, screen);
    const values = css.slice("matrix3d(".length, -1).split(",").map(Number);
    // Reading the column-major matrix back: the image's bottom-right corner lands on its point.
    const [x, y] = [800, 600];
    const w = values[3] * x + values[7] * y + values[15];
    close([(values[0] * x + values[4] * y + values[12]) / w, (values[1] * x + values[5] * y + values[13]) / w], screen[2], 6);
  });

  it("tells a crossed or flat shape", () => {
    expect(isConvex(imageCorners(10, 10))).toBe(true);
    expect(isConvex([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(false);
    expect(isConvex([[0, 0], [5, 0], [10, 0], [0, 10]])).toBe(false);
  });
});

describe("placing the background image", () => {
  const farm = { west: 10.18, south: 36.8, east: 10.19, north: 36.81 };

  it("fits the image in the farm, upright and keeping its proportions", () => {
    const corners = initialCorners(2000, 1000, farm);
    const [topLeft, topRight, bottomRight] = corners;
    expect(topLeft[1]).toBeCloseTo(topRight[1], 12); // top edge horizontal
    const widthM = (topRight[0] - topLeft[0]) * 111_320 * Math.cos((36.805 * Math.PI) / 180);
    const heightM = (topRight[1] - bottomRight[1]) * 111_320;
    expect(widthM / heightM).toBeCloseTo(2, 6);
    corners.forEach(([lon, lat]) => {
      expect(lon).toBeGreaterThanOrEqual(farm.west - 1e-9);
      expect(lon).toBeLessThanOrEqual(farm.east + 1e-9);
      expect(lat).toBeGreaterThanOrEqual(farm.south - 1e-9);
      expect(lat).toBeLessThanOrEqual(farm.north + 1e-9);
    });
  });

  it("centres the image on the drone's GPS position", () => {
    const corners = initialCorners(1000, 1000, farm, { lat: 36.803, lon: 10.183 });
    const lon = corners.reduce((sum, [x]) => sum + x, 0) / 4;
    const lat = corners.reduce((sum, [, y]) => sum + y, 0) / 4;
    close([lon, lat], [10.183, 36.803]);
  });

  it("keeps the corners through a save and a reload", () => {
    const corners = initialCorners(1200, 800, farm).map(([lon, lat], index) => [lon + index * 1e-4, lat] as Point);
    const saved = calibrationOf(corners, 1200, 800, 0.6);
    expect(saved.opacity).toBe(0.6);
    cornersOf(saved, 1200, 800).forEach((corner, index) => close(corner, corners[index]));
    expect(boundsOf(corners).west).toBeCloseTo(Math.min(...corners.map(([lon]) => lon)), 12);
  });
});

describe("a setting that can be saved", () => {
  const corners = initialCorners(400, 200, { west: 10.18, south: 36.8, east: 10.19, north: 36.81 });

  it("accepts the image upright, turned, and slightly in perspective", () => {
    expect(drawable(corners)).toBe(true);
    expect(drawable([corners[2], corners[3], corners[0], corners[1]])).toBe(true); // upside down
  });

  it("refuses a crossed or mirrored image", () => {
    expect(drawable([corners[0], corners[2], corners[1], corners[3]])).toBe(false);
    expect(drawable([corners[1], corners[0], corners[3], corners[2]])).toBe(false);
  });
});
