import {
  CanvasTexture,
  LinearFilter,
  Texture,
  Vector2,
  type WebGLRenderer,
} from "three";

const tile = 128;
type Patch = { x: number; y: number; image: ImageData };
type Tile = { pixels: Uint32Array; stable?: string };

// Coordinates are canvas pixels, measured from the top left. Include both
// frames so a moved or disappearing graphic also clears its old location.
export function createOverlay(ctx: CanvasRenderingContext2D) {
  const canvas = ctx.canvas;
  const texture = new CanvasTexture(canvas);
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  const source = new Texture<ImageData>();
  const destination = new Vector2();
  const marked = new Map<number, string | undefined>();
  let previous = new Map<number, Tile>();
  let reset = true;
  const patches: Patch[] = [];

  function resize() {
    texture.dispose();
    previous.clear();
    marked.clear();
    reset = true;
  }

  function mark(
    x: number,
    y: number,
    width: number,
    height: number,
    stable?: string,
  ) {
    const right = Math.min(canvas.width, x + width);
    const bottom = Math.min(canvas.height, y + height);
    const left = Math.max(0, Math.floor(x / tile) * tile);
    const top = Math.max(0, Math.floor(y / tile) * tile);
    for (let j = top; j < bottom; j += tile) {
      for (let i = left; i < right; i += tile) {
        const key = j * canvas.width + i;
        // Any overlapping graphic invalidates a static tile, even under a
        // translucent card. Recheck it when the overlap goes away too.
        marked.set(key, marked.has(key) ? undefined : stable);
      }
    }
  }

  function prepare(forceFull: boolean) {
    const { width, height } = canvas;
    // Night lights can cover the whole screen. Avoid hundreds of small reads
    // on dense frames and refresh once more when leaving that mode.
    const dense = forceFull || marked.size * tile * tile > width * height * 0.5;
    const full = reset || dense;
    reset = dense;
    patches.length = 0;
    const next = new Map<number, Tile>();
    if (!dense) {
      for (const key of previous.keys())
        if (!marked.has(key)) marked.set(key, undefined);
      for (const [key, stable] of marked) {
        const old = previous.get(key);
        if (stable && old?.stable === stable) {
          next.set(key, old);
          continue;
        }
        const x = key % width;
        const y = Math.floor(key / width);
        const image = ctx.getImageData(
          x,
          y,
          Math.min(tile, width - x),
          Math.min(tile, height - y),
        );
        const pixels = new Uint32Array(image.data.buffer);
        let visible = false,
          changed = false;
        for (let i = 0; i < pixels.length; i++) {
          if (pixels[i]) visible = true;
          if (pixels[i] !== (old?.pixels[i] ?? 0)) changed = true;
          if (visible && changed) break;
        }
        if (visible || stable) next.set(key, { pixels, stable });
        if (!full && changed) patches.push({ x, y, image });
      }
    }
    previous = next;
    marked.clear();
    return full;
  }

  function upload(renderer: WebGLRenderer, full: boolean) {
    if (full) {
      texture.needsUpdate = true;
      renderer.initTexture(texture);
      return canvas.width * canvas.height;
    }
    let pixels = 0;
    for (const { x, y, image } of patches) {
      source.image = image;
      // Three flips the source rows for CanvasTexture. Position the patch
      // relative to the bottom edge of the destination texture as well.
      destination.set(x, canvas.height - y - image.height);
      renderer.copyTextureToTexture(source, texture, null, destination);
      pixels += image.width * image.height;
    }
    return pixels;
  }

  return { texture, resize, mark, prepare, upload };
}

export type MarkOverlay = ReturnType<typeof createOverlay>["mark"];
