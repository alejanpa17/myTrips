import { it, expect } from "vitest";
import { timeline, unit, geo, path, arc, sample } from "./timeline";
it("takes the short arc across the date line", () => {
  const line = path([
    { lat: 0, lon: 179 },
    { lat: 0, lon: -179 },
  ]);
  expect(line.km).toBeCloseTo(222.39, 1);
  expect(Math.abs(geo(line.at(0.5)).lon)).toBeCloseTo(180);
});
it("handles poles, antipodes, repeated stops, and arbitrary seeks", () => {
  for (const b of [
    { lat: 0, lon: 0 },
    { lat: 0, lon: 180 },
    { lat: 89.999, lon: 180 },
    { lat: 0.00001, lon: 180 },
  ]) {
    const line = arc(unit({ lat: 0, lon: 0 }), unit(b));
    expect(line.at(0.5).length()).toBeCloseTo(1);
    expect(line.at(1)).toEqual(unit(b));
  }
  const film = timeline(Array.from({ length: 366 }, (_, i) => sample[i % 2]));
  expect(
    film.frame(film.duration).normal.distanceTo(unit(sample[1])),
  ).toBeLessThan(1e-8);
  expect(film.frame(0).normal).toEqual(unit(sample[0]));
});
it("parameterizes by distance", () =>
  expect(
    geo(path([0, 1, 2, 10].map((lon) => ({ lat: 0, lon }))).at(0.5)).lon,
  ).toBeCloseTo(5));
