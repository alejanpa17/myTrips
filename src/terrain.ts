import { clamp, geo, rad, R, type Film, type Point } from "./timeline";
import type { Sources } from "./config";
import { Vector3 } from "three";
import ids from "./regions.json";
const localTiles = new Set(ids);
export interface Provider {
  sample(p: Point): number;
}
function xy(p: Point, z: number) {
  const n = 2 ** z;
  return [
    n * (0.5 + p.lon / 360),
    n *
      (0.5 - Math.asinh(Math.tan(clamp(p.lat, -85, 85) * rad)) / (2 * Math.PI)),
  ];
}
const key = (x: number, y: number, n: number) => ((x + n) % n) + y * n;
export class Terrarium implements Provider {
  tiles = new Map<number, Float32Array>();
  constructor(
    public z: number,
    public fallback: Provider,
  ) {}
  sample(p: Point) {
    const [x, y] = xy(p, this.z),
      n = 2 ** this.z;
    const u = x * 256 - 0.5,
      v = y * 256 - 0.5,
      i = Math.floor(u),
      j = Math.floor(v);
    const read = (x: number, y: number) =>
      this.tiles.get(key(Math.floor(x / 256), Math.floor(y / 256), n))?.[
        (x & 255) + 256 * (y & 255)
      ];
    const a = read(i, j),
      b = read(i + 1, j),
      c = read(i, j + 1),
      d = read(i + 1, j + 1);
    if (
      a === undefined ||
      b === undefined ||
      c === undefined ||
      d === undefined
    )
      return this.fallback.sample(p);
    const fx = u - i,
      fy = v - j;
    const detail =
      (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    const col = Math.floor(x),
      row = Math.floor(y),
      left = x - col,
      top = y - row;
    const has = (a: number, b: number) => this.tiles.has(key(a, b, n));
    const weight = clamp(
      8 *
        Math.min(
          has(col - 1, row) ? 1 : left,
          has(col + 1, row) ? 1 : 1 - left,
          has(col, row - 1) ? 1 : top,
          has(col, row + 1) ? 1 : 1 - top,
        ),
    );
    return weight >= 1
      ? detail
      : detail * weight + this.fallback.sample(p) * (1 - weight);
  }
}
export async function prepareTerrain(
  film: Film,
  s: Sources,
  base: Provider,
  signal: AbortSignal,
  progress: (value: number) => void,
) {
  const near = film.legs.filter((l) => l.route.km < 1500 || !l.air);
  const km = near.reduce((v, l) => Math.min(v, l.route.km), 1000);
  const z = !s.detail
    ? 9
    : clamp(Math.round(Math.log2(60000 / Math.max(20, km))), 6, 11);
  const result = new Terrarium(z, base),
    n = 2 ** z;
  const requests = new Set<number>();
  for (const l of near) {
    const count = clamp(Math.ceil((l.route.km * n) / 15000), 1, 256);
    for (let i = 0; i <= count; i++) {
      const p = geo(l.route.at(i / count));
      if (Math.abs(p.lat) > 85) continue;
      const [x, y] = xy(p, z).map(Math.floor);
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++)
          if (y + b >= 0 && y + b < n) requests.add(key(x + a, y + b, n));
    }
  }
  if (!s.detail)
    for (const id of requests) if (!localTiles.has(id)) requests.delete(id);
  const queue = [...requests].slice(0, 100);
  let failed = requests.size - queue.length;
  const cache =
    s.detail && "caches" in globalThis
      ? await caches.open("travel-terrain")
      : null;
  async function load() {
    const ctx = document
      .createElement("canvas")
      .getContext("2d", { willReadFrequently: true })!;
    ctx.canvas.width = ctx.canvas.height = 256;
    while (queue.length) {
      signal.throwIfAborted();
      const id = queue.shift()!;
      const url = !s.detail
        ? "./relief/" + id + ".png"
        : s.dem
            .replace("{z}", String(z))
            .replace("{x}", String(id % n))
            .replace("{y}", String(Math.floor(id / n)))
            .replace("{key}", encodeURIComponent(s.key));
      try {
        const hit = await cache?.match(url);
        const response =
          hit ??
          (await fetch(url, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
            referrerPolicy: "no-referrer",
          }));
        if (!response.ok) throw Error();
        const blob = await response.blob();
        const img = await createImageBitmap(blob, {
          colorSpaceConversion: "none",
        });
        ctx.drawImage(img, 0, 0, 256, 256);
        img.close();
        const data = ctx.getImageData(0, 0, 256, 256).data;
        const h = new Float32Array(65536);
        for (let i = 0; i < h.length; i++)
          h[i] =
            Math.max(
              0,
              data[i * 4] * 256 +
                data[i * 4 + 1] +
                data[i * 4 + 2] / 256 -
                32768,
            ) /
            1000 /
            R;
        result.tiles.set(id, h);
        if (!hit && cache) await cache.put(url, new Response(blob));
      } catch {
        failed++;
      }
      progress((result.tiles.size + failed) / requests.size);
    }
  }
  await Promise.all(Array.from({ length: 4 }, load));
  return { result, failed };
}
// Concentric meshes stay dense around the subject, tapering to the horizon.
export function rings(cols = 224, rows = 110) {
  const array = new Float32Array((rows + 1) * cols * 3),
    indices = [];
  for (let j = 1; j <= rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * cols + i,
        b = j * cols + ((i + 1) % cols);
      indices.push(a - cols, a, b, b, b - cols, a - cols);
    }
  const v = new Vector3();
  const angles = Array.from(
    { length: cols },
    (_, i) => (2 * Math.PI * i) / cols,
  );
  const sine = angles.map(Math.sin),
    cosine = angles.map(Math.cos);
  function update(
    normal: Vector3,
    east: Vector3,
    north: Vector3,
    distance: number,
    relief: Provider,
    gain: number,
  ) {
    const extent = Math.min(Math.PI, Math.acos(1 / (1 + distance)) + 0.13);
    const exponent = clamp(Math.log2(extent / (distance * 0.42)), 1, 4.2);
    for (let j = 0, k = 0; j <= rows; j++) {
      const angle = extent * (j / rows) ** exponent;
      const s = Math.sin(angle);
      for (let i = 0; i < cols; i++) {
        v.copy(normal)
          .multiplyScalar(Math.cos(angle))
          .addScaledVector(east, s * cosine[i])
          .addScaledVector(north, s * sine[i]);
        v.multiplyScalar(1 + relief.sample(geo(v)) * gain).toArray(array, k);
        k += 3;
      }
    }
  }
  return { indices, array, update };
}
