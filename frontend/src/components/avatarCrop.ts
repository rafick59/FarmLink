/**
 * Square crop of a profile photo: the picture moves and zooms under a fixed square frame.
 *
 * `zoom` 1 = the picture just covers the frame (its short side fills it); `offset` = where the
 * picture's centre is, relative to the frame's centre, in frame pixels.
 */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
/** The sent square, in pixels: enough for the server's 512 px, small to send from a phone. */
export const OUTPUT_MAX = 1024;

export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

export const clampZoom = (zoom: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** Screen pixels per picture pixel. */
export function scaleFor(image: Size, frame: number, zoom: number): number {
  return (frame / Math.min(image.width, image.height)) * zoom;
}

/** Keep the picture covering the whole frame: no empty edge can come into the square. */
export function clampOffset(offset: Point, image: Size, frame: number, zoom: number): Point {
  const scale = scaleFor(image, frame, zoom);
  const spareX = Math.max(0, (image.width * scale - frame) / 2);
  const spareY = Math.max(0, (image.height * scale - frame) / 2);
  // `+ 0` turns a -0 (no room to move) into a plain 0.
  return {
    x: Math.min(spareX, Math.max(-spareX, offset.x)) + 0,
    y: Math.min(spareY, Math.max(-spareY, offset.y)) + 0,
  };
}

/** The part of the picture inside the frame, in picture pixels (always a square). */
export function cropArea(image: Size, frame: number, zoom: number, offset: Point) {
  const scale = scaleFor(image, frame, zoom);
  const side = frame / scale;
  const x = image.width / 2 - offset.x / scale - side / 2;
  const y = image.height / 2 - offset.y / scale - side / 2;
  return {
    x: Math.min(image.width - side, Math.max(0, x)),
    y: Math.min(image.height - side, Math.max(0, y)),
    side,
  };
}

/** Draw the chosen square and return it as a file ready to send (PNG keeps transparency). */
export async function cropToBlob(
  image: HTMLImageElement,
  frame: number,
  zoom: number,
  offset: Point,
  type: string,
): Promise<Blob> {
  const area = cropArea({ width: image.naturalWidth, height: image.naturalHeight }, frame, zoom, offset);
  const output = Math.max(1, Math.min(OUTPUT_MAX, Math.round(area.side)));
  const canvas = document.createElement("canvas");
  canvas.width = output;
  canvas.height = output;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas unavailable");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, area.x, area.y, area.side, area.side, 0, 0, output, output);
  const outputType = type === "image/png" ? "image/png" : "image/jpeg";
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Crop failed"))), outputType, 0.92);
  });
}
