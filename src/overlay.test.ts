import { expect, test } from "vitest";
import type { Texture, Vector2, WebGLRenderer } from "three";
import { createOverlay } from "./overlay";

test("overlay skips identical tiles and clears old pixels across tile and frame edges", () => {
  const canvas = { width: 341, height: 289 };
  let dot: [number, number] | undefined;
  const overlay = createOverlay({
    canvas,
    getImageData(x: number, y: number, width: number, height: number) {
      const data = new Uint8ClampedArray(width * height * 4);
      if (
        dot &&
        dot[0] >= x &&
        dot[0] < x + width &&
        dot[1] >= y &&
        dot[1] < y + height
      )
        data[((dot[1] - y) * width + dot[0] - x) * 4 + 3] = 255;
      return { data, width, height };
    },
  } as unknown as CanvasRenderingContext2D);
  const uploads: number[][] = [];
  const renderer = {
    initTexture() {
      uploads.push([canvas.width, canvas.height]);
    },
    copyTextureToTexture(
      source: Texture<ImageData>,
      _: Texture,
      __: null,
      at: Vector2,
    ) {
      const { width, height, data } = source.image;
      uploads.push([at.x, at.y, width, height, data.includes(255) ? 1 : 0]);
    },
  } as unknown as WebGLRenderer;
  function draw(point?: [number, number], lights = false) {
    dot = point;
    if (dot) overlay.mark(dot[0] - 3, dot[1] - 3, 7, 7);
    overlay.upload(renderer, overlay.prepare(lights));
    return uploads.splice(0);
  }
  expect(draw([1, 1])).toEqual([[341, 289]]);
  expect(draw([1, 1])).toEqual([]);
  expect(draw([340, 288])).toEqual([
    [256, 0, 85, 33, 1],
    [0, 161, 128, 128, 0],
  ]);
  expect(draw()).toEqual([[256, 0, 85, 33, 0]]);
  expect(draw()).toEqual([]);
  expect(draw(undefined, true)).toEqual([[341, 289]]);
  expect(draw()).toEqual([[341, 289]]);
  expect(draw()).toEqual([]);
  canvas.width = 400;
  overlay.resize();
  expect(draw()).toEqual([[400, 289]]);
});

test("a stationary card is rechecked when its content or overlapping graphics change", () => {
  let reads = 0;
  const overlay = createOverlay({
    canvas: { width: 1280, height: 720 },
    getImageData() {
      reads++;
      return { data: new Uint8ClampedArray(128 * 128 * 4) };
    },
  } as unknown as CanvasRenderingContext2D);
  function draw(title: string, marker = false) {
    reads = 0;
    if (marker) overlay.mark(8, 8, 10, 10);
    overlay.mark(0, 0, 256, 128, title);
    overlay.prepare(false);
    return reads;
  }
  expect(draw("One")).toBe(2);
  expect(draw("One")).toBe(0);
  expect(draw("One", true)).toBe(1);
  expect(draw("One")).toBe(1);
  expect(draw("Two")).toBe(2);
  expect(draw("Two")).toBe(0);
});
