import { test, expect } from "vitest";
import { bends, cameraSpline, flightRadius } from "./travel";
import { timeline, sample, unit } from "./timeline";
test("altitude is anchored and does not inherit small fluctuations", () => {
  expect(flightRadius(1, 1.001, 0, 0.03)).toBe(1);
  expect(flightRadius(1, 1.001, 1, 0.03)).toBeCloseTo(1.001);
  expect(flightRadius(1, 1.001, 0.5, 0.03)).toBeCloseTo(1.0305);
});
test("keeps bends and removes straight excess", () => {
  const leg = timeline([
    { ...sample[0], lat: 0, lon: 0 },
    {
      ...sample[1],
      mode: "car",
      track: [
        { lat: 0, lon: 0.0002 },
        { lat: 0, lon: 0.0004 },
      ],
      lat: 0.0004,
      lon: 0.0004,
    },
  ]).legs[0];
  expect(bends(leg, 0.00000001)).toHaveLength(1);
  expect(cameraSpline(leg).getPoint(1).distanceTo(unit(leg.b))).toBeLessThan(
    1e-8,
  );
});
