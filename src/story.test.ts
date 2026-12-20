import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { PMTiles, FileSource } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import { countryLookup } from "./countries";
import { timeline, unit, distanceUnits, type Stop } from "./timeline";
import { framing } from "./camera";
import type { Country } from "./atlas";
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
  expect(film.frame(film.duration).overview).toBeCloseTo(7.5);
  expect(film.frame(film.duration).scale).toBe(0);
  for (const i of [2, 0, 1, 2]) {
    const l = film.legs[i];
    const arrival = film.frame(l.landing + 0.3);
    expect(arrival.highlight).toBe(["DE", "TH", ""][i]);
    expect(arrival.count).toBeCloseTo(0.5);
    expect(film.frame(l.landing + 0.61).count).toBe(1);
    expect(film.frame(l.landing + 2).card).toBe(1);
    expect(film.frame(l.landing + 2.51).card).toBe(0);
    expect(film.frame(l.takeoff - 0.1).active.map((p) => p.code)).toEqual([
      l.a.code,
      l.b.code,
    ]);
    expect(film.frame(l.takeoff - 0.1).visited.map((p) => p.code)).toEqual(
      i ? ["MAD"] : [],
    );
  }
});
test("plane, car and plane spawn independently and disappear before each handoff", () => {
  const mixed = timeline(
    stops.map((s, i) => (i === 2 ? { ...s, mode: "car" } : s)),
    1,
    { fadeIn: 0.5, hold: 3, fadeOut: 0.9 },
  );
  expect(mixed.frame(0.25).intensity).toBeCloseTo(0.5);
  for (const l of mixed.legs) {
    expect(mixed.frame(l.takeoff - 0.7).scale).toBe(0);
    expect(mixed.frame(l.takeoff - 0.35).phase).toBe("spawn");
    expect(mixed.frame(l.takeoff).scale).toBe(1);
    expect(mixed.frame(l.takeoff + l.travel / 2).progress).toBeCloseTo(0.5);
    expect(mixed.frame(l.landing).phase).toBe("landed");
    expect(mixed.frame(l.landing + 0.25).opacity).toBeCloseTo(0.5);
    expect(mixed.frame(l.landing + 0.51).scale).toBe(0);
  }
  expect(mixed.frame(mixed.legs[1].start + 0.1).phase).toBe("transition");
  expect(mixed.frame(mixed.legs[1].takeoff).leg.b.mode).toBe("car");
  expect(mixed.frame(mixed.legs[2].takeoff).leg.b.mode).toBe("plane");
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
