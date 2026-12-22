import { test, expect } from "vitest";
import { defaults, project, restoreOptions, themes } from "./config";
import { sample, timeline, type Stop } from "@/story/timeline";
import { exportRoute, filename, readProject, projectData } from "./routeFile";
import { split } from "@/search/places";
import { framing } from "@/render/camera";

test("new defaults and resets preserve explicitly saved settings on restore", () => {
  expect(project()).toMatchObject({
    name: "Travel Wrapped",
    options: {
      paint: "#ffffff",
      contrails: false,
      pace: 10,
      minLeg: 0.1,
      maxLeg: 5,
      transition: 0.1,
      intro: 0.35,
      zoom: 0.2,
      pitch: 1,
      rotation: 0,
      reveal: 0.25,
      highlight: { fadeIn: 0.2, hold: 2.5, fadeOut: 0.4 },
      theme: { labelOpacity: 0.55 },
      scale: 0.7,
      altitude: 1,
      burst: "strong",
      overviewTitle: "Travel Wrapped",
      outro: 3,
      vehicleFade: 0.1,
    },
  });
  const old = {
    paint: "#ff550f",
    zoom: 0.65,
    vehicleFade: 0.5,
    contrails: true,
    pace: 1,
    transition: 0.6,
  };
  expect(restoreOptions(old)).toMatchObject(old);
  expect(restoreOptions({ zoom: 0.05, minLeg: 0 })).toMatchObject({
    zoom: 0.1,
    minLeg: 0.1,
  });
  expect(restoreOptions({ zoom: 3 }).zoom).toBe(2.2);
  const film = timeline(sample);
  const start = film.legs[0].takeoff;
  expect(film.frame(start + 0.05).opacity).toBeCloseTo(0.5);
  expect(film.frame(start + 0.05).progress).toBeGreaterThan(0);
  expect(film.frame(start + 0.101).opacity).toBe(1);
});

test.each([24, 30, 60])(
  "zero outro ends on the last travel frame at %i fps",
  (fps) => {
    const f = timeline(sample, { fps, outro: 0 });
    expect(f.frameCount).toBe(Math.ceil(f.closing * fps));
    expect(f.segments.at(-1)?.kind).toBe("travel");
    expect(f.frame(f.duration)).toMatchObject({
      phase: "travel",
      overview: 0,
      finale: 0,
    });
    expect(f.frame(0).finale).toBe(0);
    expect(framing(f, f.duration, 16 / 9, 0.1, 1, 0).distance).toBeGreaterThan(
      0,
    );
  },
);

test("phase boundaries partition every frame at all output rates", () => {
  for (const fps of [24, 30, 60])
    for (const intro of [0, 0.35]) {
      const f = timeline([...sample, sample[0]], {
        fps,
        intro,
        transition: 0.17,
      });
      expect(f.segments.map((s) => s.kind)).toEqual([
        ...(intro ? ["intro"] : []),
        "travel",
        "transition",
        "travel",
        "overview",
      ]);
      let next = 0;
      for (const s of f.segments) {
        expect(s.first).toBe(next);
        expect(f.position(next / fps, true).segment).toBe(s);
        for (let j = 0; j < s.frames; j++) {
          const t = (next + j) / fps;
          const pos = f.position(t);
          expect(pos.frameIndex).toBe(next + j);
          expect(pos.renderTime).toBe(t);
          expect(pos.segment).toBe(s);
          expect(f.frame(t).phase).toBe(
            s.kind === "intro" ? "opening" : s.kind,
          );
        }
        next += s.frames;
      }
      expect(next).toBe(f.frameCount);
      expect(next / fps).toBe(f.duration);
      expect(f.position(f.duration)).toMatchObject({
        time: f.duration,
        frameIndex: next - 1,
        segment: { kind: "overview" },
      });
    }
  expect(timeline([]).segments).toEqual([]);
});

test("zoom limits keep the follow camera above Earth with a continuous horizon", () => {
  const f = timeline(sample);
  for (const zoom of [0.1, 0.3, 0.6, 2.2])
    for (const aspect of [9 / 16, 1, 16 / 9]) {
      let prior;
      for (let i = 0; i < f.frameCount; i++) {
        const t = i / f.fps,
          v = framing(f, t, aspect, zoom, 1, 0);
        expect(v.distance).toBeGreaterThan(0.01);
        expect(v.center.length()).toBeCloseTo(1);
        expect(v.center.dot(v.east)).toBeCloseTo(0);
        if (prior) expect(prior.center.angleTo(v.center)).toBeLessThan(0.08);
        if (t < f.closing)
          expect(v.center.distanceTo(f.frame(t).normal)).toBeLessThan(
            v.distance * 0.0121,
          );
        prior = v;
      }
    }
});

test("portable files round trip projects, tracks, leg settings and exact duration without device data", () => {
  const stops: Stop[] = [
    sample[0],
    {
      ...sample[1],
      date: "2026-03-16",
      mode: "car",
      vehicle: { paint: "#123456", scale: 1.6 },
      track: [{ lat: 23, lon: -35 }],
    },
    sample[0],
  ];
  const trip = project("A & B / Trip?", stops);
  trip.options = {
    ...defaults,
    fps: 24,
    theme: themes[4],
    miles: true,
    pace: 2.4,
    zoom: 0.1,
    minLeg: 0.1,
    countries: { PT: "#abcdef" },
    outro: 0,
    overviewTitle: "Across the Atlantic",
  };
  Object.assign(trip.options, { key: "SECRET", tiles: ["CACHE"] });
  Object.assign(stops[1], { trackingId: "SECRET" });
  for (const ext of ["json", "txt", "geojson"] as const) {
    const file = exportRoute(trip, ext);
    expect(file.text).not.toContain(trip.id);
    expect(file.text).not.toMatch(/SECRET|CACHE/);
    const copy = readProject(file.text)!;
    expect(copy.id).not.toBe(trip.id);
    expect(projectData(copy)).toEqual(projectData(trip));
    expect(timeline(copy.stops, copy.options).duration).toBe(
      timeline(stops, trip.options).duration,
    );
    if (ext === "txt") expect(split(file.text)).toEqual(["JFK", "LIS", "JFK"]);
  }
  expect(exportRoute(trip, "txt", trip.stops, false).text).toBe(
    "JFK > LIS > JFK",
  );
  expect(filename("Travel Wrapped", "json")).toBe("Travel-Wrapped.json");
  expect(filename("../\\CON", "txt")).toBe("_CON.txt");
  for (const version of [0, 2])
    expect(() =>
      readProject(JSON.stringify({ ...projectData(trip), version })),
    ).toThrow(/Unsupported.*version/);
});
test("old stop names and exact coordinates survive a directory update", () => {
  const stops = [
    { name: "München", cc: "DE", lat: 48.13701, lon: 11.57527, mode: "plane" },
    {
      name: "Salzburg",
      cc: "AT",
      code: "LOSL",
      lat: 47.808,
      lon: 13.003,
      mode: "plane",
    },
  ];
  const legacy = projectData(project("Alps", stops));
  const file = JSON.stringify({
    ...legacy,
    options: { ...legacy.options, overviewTitle: undefined },
  });
  const restored = readProject(file)!;
  expect(restored.options.overviewTitle).toBe("Travel Wrapped");
  expect(restored.stops).toMatchObject(stops);
  for (const ext of ["json", "txt", "geojson"] as const)
    expect(readProject(exportRoute(restored, ext).text)?.stops).toMatchObject(
      stops,
    );
});

test("an automatic road is frozen for offline sharing without provider settings", () => {
  const trip = project("Road", [sample[0], { ...sample[1], mode: "car" }]);
  const resolved = [
    sample[0],
    { ...trip.stops[1], track: [{ lon: -10, lat: 50 }] },
  ];
  const copy = readProject(exportRoute(trip, "json", resolved).text)!;
  expect(copy.stops[1].pathSource).toBe("road");
  expect(timeline(copy.stops, copy.options).frameCount).toBe(
    timeline(resolved).frameCount,
  );
  expect(readProject(exportRoute(trip, "json").text)?.stops[1].pathSource).toBe(
    "direct",
  );
});
