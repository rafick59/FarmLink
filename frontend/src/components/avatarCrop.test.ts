import { describe, expect, it } from "vitest";

import { clampOffset, clampZoom, cropArea, MAX_ZOOM } from "./avatarCrop";

const landscape = { width: 1200, height: 800 };
const frame = 300;

describe("square crop of a profile photo", () => {
  it("takes the centred square of the short side by default", () => {
    expect(cropArea(landscape, frame, 1, { x: 0, y: 0 })).toEqual({ x: 200, y: 0, side: 800 });
  });

  it("zooming in takes a smaller square around the same centre", () => {
    expect(cropArea(landscape, frame, 2, { x: 0, y: 0 })).toEqual({ x: 400, y: 200, side: 400 });
  });

  it("moving the picture to the right shows its left part", () => {
    const offset = clampOffset({ x: 1000, y: 0 }, landscape, frame, 1);
    expect(offset).toEqual({ x: 75, y: 0 }); // never beyond the picture's edge
    expect(cropArea(landscape, frame, 1, offset)).toEqual({ x: 0, y: 0, side: 800 });
  });

  it("never lets an empty edge into the frame, nor zooms out of range", () => {
    expect(clampOffset({ x: 0, y: -500 }, landscape, frame, 1)).toEqual({ x: 0, y: 0 });
    expect(clampZoom(0.2)).toBe(1);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
  });
});
