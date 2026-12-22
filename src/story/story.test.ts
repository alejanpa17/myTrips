import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PMTiles, FileSource } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { countryLookup } from "@/search/countries";
import { timeline, unit, distanceUnits, type Stop } from "./timeline";
import { aboveDot, distanceText } from "./story";
import { framing, heading, revealAmount } from "@/render/camera";
import type { Country } from "@/render/atlas";
const stops: Stop[] = [
  {
    name: "Madrid",
    code: "MAD",
    lat: 40.49341,
    lon: -3.57225,
    cc: "ES",
    mode: "plane",
  },
  {
    name: "Munich",
    code: "MUC",
    lat: 48.3538,
    lon: 11.7861,
    cc: "DE",
    mode: "plane",
  },
  {
    name: "Bangkok",
    code: "BKK",
    lat: 13.6811,
    lon: 100.747,
    cc: "TH",
    mode: "plane",
  },
];
stops.push({ ...stops[1] });
const film = timeline(stops);
test("the complete 30 fps story has one highlight per country and three distinct vehicle lifetimes", () => {
  const highlights: string[] = [];
  const spawns: string[] = [];
  let previousCountry = "";
  let visible = false;
  for (let frame = 0; frame < Math.ceil(film.duration * 30); frame++) {
    const state = film.frame(frame / 30);
    const country = state.intensity > 0 ? state.highlight : "";
    if (country && country !== previousCountry) highlights.push(country);
    previousCountry = country;
    if (state.scale > 0 && !visible) spawns.push(state.leg.a.code!);
    visible = state.scale > 0;
  }
  expect(highlights).toEqual(["ES", "DE", "TH"]);
  expect(spawns).toEqual(["MAD", "MUC", "BKK"]);
  expect(visible).toBe(false);
});
test("great-circle flights, distance along bends and rounded totals for both units", () => {
  expect(film.legs.map((l) => distanceUnits(l.route.km))).toEqual([
    1496, 8800, 8800,
  ]);
  expect(film.total()).toBe(19096);
  expect(film.total(true)).toBe(11866);
  const route = [
    { ...stops[0], lat: 0, lon: 0 },
    { ...stops[1], lat: 1, lon: 1, track: [{ lat: 0, lon: 1 }] },
  ];
  expect(timeline(route).km).toBeCloseTo(157.249, 2);
  route[1].mode = "car";
  expect(timeline(route).km).toBeCloseTo(222.39, 2);
});
test("first visits and per-leg counts survive arbitrary seeks and a repeated arrival", () => {
  expect(film.countries).toEqual(["ES", "DE", "TH"]);
  expect(film.destinations).toHaveLength(3);
  expect(film.frame(0.9).highlight).toBe("ES");
  expect(film.frame(film.duration).overview).toBeCloseTo(
    182 / 30 - film.closing,
  );
  expect(film.frame(film.duration).scale).toBe(0);
  for (const i of [2, 0, 1, 2]) {
    const l = film.legs[i];
    const arrival = film.frame(l.landing + 0.15);
    expect(arrival.highlight).toBe(["DE", "TH", ""][i]);
    expect(arrival.count).toBeCloseTo(0.5);
    expect(film.frame(l.landing + 0.61).count).toBe(1);
    expect(film.frame(l.landing + 0.89).distanceAlpha).toBe(1);
    expect(film.frame(l.start).active.map((p) => p.code)).toEqual([
      l.a.code,
      l.b.code,
    ]);
    expect(film.frame(l.start).visited.map((p) => p.code)).toEqual(
      i ? ["MAD"] : [],
    );
  }
});
test("touchdown collapses the previous model before the burst settles", () => {
  // Give the distance label time to finish fading before the next arrival.
  const slow = timeline(stops, { pace: 4.5 });
  for (const l of slow.legs) {
    const sample = (t: number) => slow.frame(l.landing + t);
    expect(sample(0).outgoing).toBe(l);
    expect(sample(0.05).shrink).toBeCloseTo(0.5);
    expect(sample(0.1).outgoing).toBeUndefined();
    expect(sample(0.1).burst).toBeCloseTo(1);
    expect(sample(0.1).ring).toBeGreaterThan(sample(0.3).ring);
    expect(sample(0.5).burst).toBeCloseTo(0);
    expect(sample(0.5).ring).toBeCloseTo(0);
    expect(sample(0.31).distanceAlpha).toBe(1);
    expect(sample(1.05).distanceAlpha).toBeCloseTo(0.5);
    expect(sample(1.201).distanceAlpha).toBe(0);
  }
  for (const burst of ["off", "subtle", "strong"] as const) {
    const f = timeline(stops, { burst });
    expect(f.frame(f.legs[0].landing + 0.1).burst).toBeCloseTo(
      { off: 0, subtle: 0.5, strong: 1 }[burst],
    );
  }
});
test("motion begins during the fade and never waits on the landing effects", () => {
  const mixed = timeline(
    stops.map((s, i) => (i === 2 ? { ...s, mode: "car" } : s)),
    {
      transition: 0.35,
      vehicleFade: 0.6,
      highlight: { fadeIn: 0.5, hold: 6, fadeOut: 0.9 },
    },
  );
  for (const [i, l] of mixed.legs.entries()) {
    expect(mixed.frame(l.takeoff).opacity).toBe(0);
    const moving = mixed.frame(l.takeoff + 0.3);
    expect(moving.opacity).toBeCloseTo(0.5);
    expect(moving.scale).toBeCloseTo(0.925);
    expect(moving.progress).toBeGreaterThan(0);
    expect(moving.pulse).toBeGreaterThan(0);
    expect(mixed.frame(l.takeoff + 0.61).opacity).toBe(1);
    if (i === 0) continue;
    expect(l.takeoff - mixed.legs[i - 1].landing).toBeCloseTo(0.35);
    expect(moving.arrival).toBe(mixed.legs[i - 1]);
    expect(moving.distanceAlpha).toBe(1);
    expect(moving.highlight).toBe(l.a.cc);
    const overlap = mixed.frame(l.takeoff + 0.05);
    expect(overlap.opacity).toBeGreaterThan(0);
    expect(overlap.burst).toBeGreaterThan(0);
  }
  expect(mixed.duration).toBeCloseTo(
    timeline(mixed.stops, { transition: 0.35 }).duration,
  );
});
test("speed 10, logarithmic duration and configurable caps", () => {
  const halfSpeed = timeline(stops, { pace: 5 });
  for (const [i, l] of film.legs.entries()) {
    expect(halfSpeed.legs[i].travel / l.travel).toBeCloseTo(2);
    if (i) expect(l.takeoff - film.legs[i - 1].landing).toBeCloseTo(0.1);
  }
  expect(film.legs[0].travel).toBeCloseTo(0.69, 3);
  expect(film.legs[1].travel).toBeCloseTo(0.912, 3);
  for (const mode of ["plane", "car"]) {
    const route = stops.map((s) => ({ ...s, mode }));
    expect(
      timeline([route[0], { ...route[0], lat: 41 }], { pace: 16, minLeg: 1 })
        .legs[0].travel,
    ).toBe(1);
    expect(timeline(route, { pace: 16, minLeg: 2.5 }).legs[1].travel).toBe(2.5);
    const slow = timeline(route, {
      pace: 0.4,
      maxLeg: 4,
      intro: 0.15,
      outro: 3,
    });
    expect(slow.duration).toBe(461 / 30);
  }
});
test("labels stay centered above dots, lift over obstacles and hide if clipped", () => {
  expect(aboveDot(180, 120, 110, 40, [], 360)).toEqual({ x: 180, y: 85 });
  expect(
    aboveDot(180, 120, 110, 40, [[180, 120, 90, 90]], 360)!.y + 20,
  ).toBeLessThan(75);
  expect(aboveDot(180, 30, 110, 40, [], 360)).toBeUndefined();
  expect(aboveDot(10, 80, 110, 40, [], 360)).toBeUndefined();
  expect(distanceText(1496, 1, false)).toBe("+1,496 km");
  expect(distanceText(1496, 1, true)).toBe("+930 mi");
  expect(distanceText(1496, 0.5, false)).toBe("+748 km");
});
test("camera follows the vehicle within 2% of the frame and zoom changes smoothly", () => {
  for (const l of film.legs) {
    for (const aspect of [9 / 16, 1, 16 / 9]) {
      let last = 0;
      for (let j = 0; j <= 60; j++) {
        const t = l.takeoff + (l.travel * j) / 60,
          view = framing(film, t, aspect, 1, 1, 0);
        expect(
          view.center.distanceTo(film.frame(t).normal) /
            (0.65 * view.distance * Math.min(1, aspect)),
        ).toBeLessThan(0.02);
        if (last)
          expect(Math.abs(view.distance / last - 1)).toBeLessThan(0.145);
        last = view.distance;
      }
    }
  }
});
test("a far arrival fades on approach, a nearby stop starts visible", () => {
  const amount = (f: typeof film, t: number) =>
    revealAmount(f, t, 9 / 16, 1, 1, 0.25, 1);
  const l = film.legs[1];
  expect(amount(film, l.start)).toBe(0);
  expect(amount(film, l.takeoff + l.travel * 0.5)).toBe(0);
  const fade = Array.from({ length: 300 }, (_, j) =>
    amount(film, l.takeoff + (l.travel * j) / 300),
  );
  expect(fade.filter((a) => a > 0 && a < 1).length).toBeGreaterThan(15);
  // At landing, the next leg takes ownership of the destination marker.
  expect(fade.at(-1)).toBeCloseTo(1, 3);
  expect(amount(film, l.landing - 1e-6)).toBeCloseTo(1, 8);
  const near = timeline([stops[0], { ...stops[0], lat: stops[0].lat + 0.001 }]);
  expect(amount(near, 0)).toBe(1);
});
test("arc length controls road speed even across a sharp corner", () => {
  const f = timeline([
    { ...stops[0], lat: 0, lon: 0 },
    { ...stops[1], lat: 1, lon: 1, mode: "car", track: [{ lat: 0, lon: 1 }] },
  ]);
  const l = f.legs[0];
  for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    const p = (t - 0.04) / 0.92;
    const state = f.frame(l.takeoff + t * l.travel);
    expect(state.progress).toBeCloseTo(p, 8);
    expect(state.normal.distanceTo(l.route.at(p))).toBeLessThan(1e-8);
  }
  expect(
    heading(l, 0.4999, 0.02).dot(heading(l, 0.5001, 0.02)),
  ).toBeGreaterThan(0.99);
});
test("camera joins stay continuous across handoffs and closing frame fits every stop", () => {
  for (const aspect of [9 / 16, 1, 16 / 9]) {
    const at = (t: number) => framing(film, t, aspect, 1, 1, 0);
    for (const t of [...film.legs.slice(1).map((l) => l.start), film.closing]) {
      expect(at(t - 0.00001).distance).toBeCloseTo(at(t).distance, 3);
      expect(at(t - 0.00001).center.distanceTo(at(t).center)).toBeLessThan(
        0.0001,
      );
    }
    const final = at(film.duration);
    for (const p of stops)
      expect(unit(p).dot(final.center) * (1 + final.distance)).toBeGreaterThan(
        1,
      );
  }
});
test("Natural Earth polygons cover airports, enclaves, overseas territories and both sides of the date line", async () => {
  const archive = new PMTiles(
    new FileSource(
      new File([readFileSync("public/world.pmtiles")], "world.pmtiles"),
    ),
  );
  const tile = await archive.getZxy(0, 0, 0);
  const layer = new VectorTile(new PbfReader(new Uint8Array(tile!.data))).layers
    .countries;
  const nations = Array.from({ length: layer.length }, (_, i) => {
    const f = layer.feature(i);
    const paths = f
      .loadGeometry()
      .map((ring) =>
        Float32Array.from(
          ring.flatMap(({ x, y }) => [
            (4096 * x) / f.extent,
            2048 *
              (0.5 -
                Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / f.extent))) /
                  Math.PI),
          ]),
        ),
      );
    return { ...f.properties, paths } as Country;
  });
  const locate = countryLookup(nations);
  for (const { lat, lon, cc } of stops) expect(locate({ lat, lon })).toBe(cc);
  expect(locate({ lat: -29.31, lon: 27.5 })).toBe("LS");
  expect(locate({ lat: -21.14, lon: 55.53 })).toBe("RE");
  expect(locate({ lat: 47.59, lon: 7.53, cc: "CH", code: "BSL" })).toBe("CH");
  expect(locate({ lat: 66.5, lon: 179.9 })).toBe("RU");
  expect(locate({ lat: 66.5, lon: -179.9 })).toBe("RU");
  expect(locate({ lat: 0, lon: 0 })).toBe("");
});
