import { expect, test } from "vitest";
import { Terrarium, rings, updateNormals } from "./terrain";
import { BufferAttribute, BufferGeometry, Vector3 } from "three";
import { geo, unit } from "@/story/timeline";

test("bilinear samples span tile seams and wrap around the date line", () => {
  const tiles = new Map<number, Float32Array>();
  for (let i = 0; i < 4; i++) tiles.set(i, new Float32Array(65536).fill(1 + i));
  const provider = new Terrarium(1, { sample: () => 0 }, tiles);
  expect(provider.sample({ lat: 0, lon: 0 })).toBeCloseTo(2.5);
  expect(provider.sample({ lat: 0, lon: -180 })).toBeCloseTo(2.5);
  expect(provider.sample({ lat: 0, lon: 180 })).toBeCloseTo(2.5);
  const missing = new Terrarium(1, { sample: () => 0 }, new Map());
  expect(missing.sample({ lat: 0, lon: 0 })).toBe(0);
});

test("isolated elevation tiles blend at the edges and fall back across missing seams", () => {
  const tile = new Float32Array(256 * 256).fill(10);
  const terrain = new Terrarium(1, { sample: () => 2 }, new Map([[0, tile]]));
  // Halfway through the eastern blend band at longitude -11.25.
  expect(terrain.sample({ lat: 45, lon: -11.25 })).toBe(6);
  expect(terrain.sample({ lat: 45, lon: -22.5 })).toBe(10);
  expect(terrain.sample({ lat: 45, lon: 0 })).toBe(2);
  expect(terrain.sample({ lat: 0, lon: -90 })).toBe(2);
  expect(terrain.sample({ lat: 45, lon: 90 })).toBe(2);
});

test("interpolation reads the four correct texels inside a tile", () => {
  const tile = new Float32Array(256 * 256);
  const topLeft = 127 * 256 + 127;
  tile[topLeft] = 1;
  tile[topLeft + 1] = 2;
  tile[topLeft + 256] = 4;
  tile[topLeft + 257] = 8;
  const terrain = new Terrarium(0, { sample: () => 0 }, new Map([[0, tile]]));
  expect(terrain.sample({ lat: 0, lon: 0 })).toBe(3.75);
});

test("the terrain mesh follows a close polar target and exaggerates actual vertices", () => {
  const patch = rings(48, 24);
  const n = unit({ lat: 89, lon: 12 }),
    east = new Vector3(0, 1, 0).cross(n).normalize();
  patch.update(
    n,
    east,
    n.clone().cross(east),
    0.005,
    { sample: () => 0.0002 },
    3,
  );
  const p = new Vector3().fromArray(patch.array);
  expect(p.length()).toBeCloseTo(1.0006, 6);
  expect(geo(p.normalize()).lat).toBeCloseTo(89);
  expect(patch.array.every(Number.isFinite)).toBe(true);
});

test.each([
  [128, 64],
  [160, 80],
  [416, 200],
])("ring normals match Three byte for byte at %i by %i", (cols, rows) => {
  const patch = rings(cols, rows);
  const reference = new BufferGeometry();
  reference.setIndex(new BufferAttribute(patch.indices, 1));
  reference.setAttribute("position", new BufferAttribute(patch.array, 3));
  const n = unit({ lat: 47.26, lon: 11.39 }),
    east = new Vector3(0, 1, 0).cross(n).normalize();
  const provider = {
    sample: ({ lat, lon }: { lat: number; lon: number }) =>
      Math.sin(lat * 3) * Math.cos(lon * 4) * 0.0002,
  };
  for (const distance of [0.017, 2.4]) {
    patch.update(n, east, n.clone().cross(east), distance, provider, 3);
    reference.computeVertexNormals();
    updateNormals(patch.array, patch.indices, patch.normals);
    const expected = reference.getAttribute("normal").array;
    expect(
      Buffer.from(patch.normals.buffer).equals(Buffer.from(expected.buffer)),
    ).toBe(true);
  }
});
