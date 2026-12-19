import { expect, test } from "vitest";
import { Terrarium, rings } from "./terrain";
import { Vector3 } from "three";
import { geo, unit } from "./timeline";

test("bilinear samples span tile seams and wrap around the date line", () => {
  const provider = new Terrarium(1, { sample: () => 0 });
  for (let i = 0; i < 4; i++)
    provider.tiles.set(i, new Float32Array(65536).fill(1 + i));
  expect(provider.sample({ lat: 0, lon: 0 })).toBeCloseTo(2.5);
  expect(provider.sample({ lat: 0, lon: -180 })).toBeCloseTo(2.5);
  expect(provider.sample({ lat: 0, lon: 180 })).toBeCloseTo(2.5);
  provider.tiles.clear();
  expect(provider.sample({ lat: 0, lon: 0 })).toBe(0);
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
