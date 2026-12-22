import { clamp, geo, rad, R, type Film, type Point } from "@/story/timeline";
import type { Sources } from "@/state/config";
import type { Vector3 } from "three";
import ids from "@/data/regions.json";
const localTiles = new Set(ids);
export interface Provider {
  sample(p: Point): number;
}
function tileY(lat: number, n: number) {
  return (
    n * (0.5 - Math.asinh(Math.tan(clamp(lat, -85, 85) * rad)) / (2 * Math.PI))
  );
}
const key = (x: number, y: number, n: number) => ((x + n) % n) + y * n;
export class Terrarium implements Provider {
  private readonly n: number;
  private readonly columns: Uint8Array;
  constructor(
    z: number,
    public fallback: Provider,
    readonly tiles: ReadonlyMap<number, Float32Array>,
  ) {
    this.n = 2 ** z;
    this.columns = new Uint8Array(this.n);
    for (const id of tiles.keys()) this.columns[id % this.n] = 1;
  }
  sample(p: Point) {
    const n = this.n;
    const x = n * (0.5 + p.lon / 360),
      u = x * 256 - 0.5,
      i = Math.floor(u);
    // All four samples are required, so a missing western column rules
    // out detailed relief before doing the Mercator transform.
    const tx = Math.floor(i / 256);
    if (!this.columns[(tx + n) % n]) return this.fallback.sample(p);
    const y = tileY(p.lat, n),
      v = y * 256 - 0.5,
      j = Math.floor(v);
    const ty = Math.floor(j / 256);
    const tile = this.tiles.get(key(tx, ty, n));
    if (!tile) return this.fallback.sample(p);
    const dx = i & 255,
      dy = j & 255,
      offset = dx + 256 * dy;
    const right = dx === 255 ? this.tiles.get(key(tx + 1, ty, n)) : tile;
    const below = dy === 255 ? this.tiles.get(key(tx, ty + 1, n)) : tile;
    const diagonal =
      dy !== 255
        ? right
        : dx !== 255
          ? below
          : this.tiles.get(key(tx + 1, ty + 1, n));
    if (!right || !below || !diagonal) return this.fallback.sample(p);
    const nextX = (i + 1) & 255,
      nextY = ((j + 1) & 255) * 256;
    const a = tile[offset],
      b = right[nextX + 256 * dy],
      c = below[dx + nextY],
      d = diagonal[nextX + nextY];
    const fx = u - i,
      fy = v - j;
    const detail =
      (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    const col = Math.floor(x),
      row = Math.floor(y),
      left = x - col,
      top = y - row;
    // The blend band is only one eighth of a tile wide.
    let edge = 0.125;
    if (left < edge && !this.tiles.has(key(col - 1, row, n))) edge = left;
    if (1 - left < edge && !this.tiles.has(key(col + 1, row, n)))
      edge = 1 - left;
    if (top < edge && !this.tiles.has(key(col, row - 1, n))) edge = top;
    if (1 - top < edge && !this.tiles.has(key(col, row + 1, n))) edge = 1 - top;
    if (edge === 0.125) return detail;
    const weight = 8 * edge;
    return detail * weight + this.fallback.sample(p) * (1 - weight);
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
  const tiles = new Map<number, Float32Array>(),
    n = 2 ** z;
  const requests = new Set<number>();
  for (const l of near) {
    const count = clamp(Math.ceil((l.route.km * n) / 15000), 1, 256);
    for (let i = 0; i <= count; i++) {
      const p = geo(l.route.at(i / count));
      if (Math.abs(p.lat) > 85) continue;
      const x = Math.floor(n * (0.5 + p.lon / 360)),
        y = Math.floor(tileY(p.lat, n));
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
        tiles.set(id, h);
        if (!hit && cache) await cache.put(url, new Response(blob));
      } catch {
        failed++;
      }
      progress((tiles.size + failed) / requests.size);
    }
  }
  await Promise.all(Array.from({ length: 4 }, load));
  return { result: new Terrarium(z, base, tiles), failed };
}
// Match Three's indexed normals, including triangle order and the Float32
// rounding after each addition. Ring triangles always use three distinct indices.
export function updateNormals(
  positions: Float32Array,
  indices: Uint16Array | Uint32Array,
  normals: Float32Array,
) {
  normals.fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3,
      b = indices[i + 1] * 3,
      c = indices[i + 2] * 3;
    const cx = positions[c] - positions[b],
      cy = positions[c + 1] - positions[b + 1],
      cz = positions[c + 2] - positions[b + 2];
    const ax = positions[a] - positions[b],
      ay = positions[a + 1] - positions[b + 1],
      az = positions[a + 2] - positions[b + 2];
    const x = cy * az - cz * ay,
      y = cz * ax - cx * az,
      z = cx * ay - cy * ax;
    normals[a] += x;
    normals[a + 1] += y;
    normals[a + 2] += z;
    normals[b] += x;
    normals[b + 1] += y;
    normals[b + 2] += z;
    normals[c] += x;
    normals[c + 1] += y;
    normals[c + 2] += z;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const x = normals[i],
      y = normals[i + 1],
      z = normals[i + 2];
    const scale = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    normals[i] = x * scale;
    normals[i + 1] = y * scale;
    normals[i + 2] = z * scale;
  }
}

// Concentric meshes stay dense around the subject, tapering to the horizon.
export function rings(cols = 128, rows = 64) {
  const array = new Float32Array((rows + 1) * cols * 3),
    normals = new Float32Array(array.length),
    Index = (rows + 1) * cols > 65535 ? Uint32Array : Uint16Array,
    indices = new Index(rows * cols * 6);
  let index = 0;
  for (let j = 1; j <= rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * cols + i,
        b = j * cols + ((i + 1) % cols);
      indices[index++] = a - cols;
      indices[index++] = a;
      indices[index++] = b;
      indices[index++] = b;
      indices[index++] = b - cols;
      indices[index++] = a - cols;
    }
  const point: Point = { lat: 0, lon: 0 };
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
      const s = Math.sin(angle),
        c = Math.cos(angle);
      const nx = normal.x * c,
        ny = normal.y * c,
        nz = normal.z * c;
      for (let i = 0; i < cols; i++) {
        const e = s * cosine[i],
          u = s * sine[i];
        const x = nx + east.x * e + north.x * u,
          y = ny + east.y * e + north.y * u,
          z = nz + east.z * e + north.z * u;
        point.lat = Math.asin(clamp(y, -1, 1)) / rad;
        point.lon = Math.atan2(x, z) / rad;
        const radius = 1 + relief.sample(point) * gain;
        array[k++] = x * radius;
        array[k++] = y * radius;
        array[k++] = z * radius;
      }
    }
  }
  return { indices, array, normals, update };
}
