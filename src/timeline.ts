import { Vector3 as V, Quaternion, Matrix4 } from "three";
export type Point = { lat: number; lon: number };
export type Stop = Point & {
  name: string;
  cc: string;
  code?: string;
  date?: string;
  mode: string;
  track?: Point[];
};
export const R = 6371,
  rad = Math.PI / 180;
export const clamp = (n: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t)); // cubic Bezier (0,0,1,1)
export function unit({ lat, lon }: Point) {
  const c = Math.cos(lat * rad);
  return new V(
    Math.sin(lon * rad) * c,
    Math.sin(lat * rad),
    Math.cos(lon * rad) * c,
  );
}
export const geo = (p: V): Point => ({
  lat: Math.asin(clamp(p.y, -1, 1)) / rad,
  lon: Math.atan2(p.x, p.z) / rad,
});
const north = new V(0, 1, 0);
export function arc(a: V, b: V) {
  const axis = a.clone().cross(b);
  const angle = Math.atan2(axis.length(), a.dot(b));
  if (axis.length() < 1e-12)
    axis.crossVectors(a, Math.abs(a.y) > 0.9 ? new V(1, 0, 0) : north);
  axis.normalize();
  return {
    km: angle * R,
    axis,
    at: (u: number) =>
      u <= 0
        ? a.clone()
        : u >= 1
          ? b.clone()
          : a.clone().applyAxisAngle(axis, angle * u),
  };
}
export const flying = (mode: string) =>
  ["plane", "jet", "helicopter"].includes(mode);
export function path(points: Point[]) {
  let km = 0;
  const segments = points.slice(1).map((b, i) => {
    const segment = arc(unit(points[i]), unit(b));
    km += segment.km;
    return { ...segment, end: km };
  });
  function at(t: number) {
    const d = km * clamp(t);
    let l = 0,
      r = segments.length - 1;
    while (l < r) {
      const m = (l + r) >> 1;
      if (segments[m].end < d) l = m + 1;
      else r = m;
    }
    const seg = segments[l];
    return seg.at(seg.km ? 1 - (seg.end - d) / seg.km : 0);
  }
  return { km, at, segments };
}
export const sample: Stop[] = [
  {
    name: "New York",
    code: "JFK",
    cc: "US",
    lat: 40.6413,
    lon: -73.7781,
    mode: "plane",
  },
  {
    name: "Lisbon",
    code: "LIS",
    cc: "PT",
    lat: 38.7742,
    lon: -9.1342,
    mode: "plane",
  },
];
export const defaultTiming = { fadeIn: 0.4, hold: 2.5, fadeOut: 0.6 };
export type Timing = typeof defaultTiming;
export const stopKey = (s: Stop) =>
  [s.lat.toFixed(5), s.lon.toFixed(5)].join(",");
export const distanceUnits = (km: number, miles = false) =>
  Math.round(miles ? km / 1.609344 : km);
export const formatUnits = (value: number, miles = false) =>
  Math.round(value).toLocaleString("en-US") + (miles ? " mi" : " km");
export function timeline(
  input: Stop[],
  pace = 1,
  timing: Timing = defaultTiming,
  locate?: (p: Stop) => string,
) {
  const stops = locate ? input.map((s) => ({ ...s, cc: locate(s) })) : input;
  const { fadeIn, hold, fadeOut } = timing;
  const flash = fadeIn + hold + fadeOut;
  const visits = new Map<string, number>();
  if (stops[0]?.cc) visits.set(stops[0].cc, 0);
  let duration = 0;
  const legs = stops.slice(1).map((b, i) => {
    const a = stops[i],
      air = flying(b.mode);
    const route = path([a, ...(!air && b.track?.length ? b.track : []), b]);
    const start = duration;
    const takeoff = start + (i === 0 ? Math.max(1.1, flash) : 1.1);
    const travel = (4.45 + Math.log1p(route.km / 300) * 1.37) / pace;
    const landing = takeoff + travel;
    const first = !!b.cc && !visits.has(b.cc);
    if (first) visits.set(b.cc, landing);
    duration = landing + Math.max(2.55, first ? flash : 0);
    return {
      a,
      b,
      air,
      route,
      start,
      seconds: duration - start,
      takeoff,
      travel,
      landing,
      first,
    };
  });
  const closing = duration;
  if (legs.length) duration += 7.5;
  const countries = [...visits.keys()];
  const destinations = [
    ...new Map(
      stops
        .slice()
        .reverse()
        .map((s) => [stopKey(s), s]),
    ).values(),
  ];
  const total = (miles = false) =>
    legs.reduce((s, l) => s + distanceUnits(l.route.km, miles), 0);
  // Start with the widest pair, then expand the enclosing spherical cap.
  const points = destinations.map(unit);
  let center = points[0]?.clone() ?? unit({ lat: 30, lon: 5 });
  let radius = 0;
  if (points.length) {
    const far = (a: V) =>
      points.reduce((best, p) => (p.dot(a) < best.dot(a) ? p : best));
    const a = far(center),
      span = arc(a, far(a));
    center = span.at(0.5);
    radius = span.km / 2;
    for (const p of points) {
      const separation = arc(center, p);
      if (separation.km > radius) {
        radius = (separation.km + radius) / 2;
        center = separation.at(1 - radius / separation.km);
      }
    }
  }
  function frame(time: number) {
    time = clamp(time, 0, duration);
    const i = Math.max(
        0,
        legs.findLastIndex((l) => l.start <= time),
      ),
      leg = legs[i];
    const elapsed = leg ? time - leg.start : 0;
    const u = leg ? clamp(elapsed / leg.seconds) : 0;
    const travel = leg ? clamp((time - leg.takeoff) / leg.travel) : 0;
    const progress = ease(travel);
    const normal =
      leg?.route.at(progress) ?? unit(stops[0] ?? { lat: 30, lon: 5 });
    const landed = leg ? time - leg.landing : -1;
    const overview = legs.length ? Math.max(0, time - closing) : 0;
    const phase = !leg
      ? "idle"
      : time >= closing
        ? "overview"
        : landed >= 0
          ? "landed"
          : time >= leg.takeoff
            ? "travel"
            : time >= leg.takeoff - 0.62
              ? "spawn"
              : i
                ? "transition"
                : "opening";
    const spawn = leg ? clamp((time - leg.takeoff + 0.62) / 0.54) : 0;
    const opacity = 1 - ease(landed / 0.5);
    const scale = (1 - (1 - spawn) ** 3) * opacity;
    const card = ease(landed / 0.32) * (1 - ease((landed - 2.1) / 0.4));
    const count = ease(landed / 0.6);
    const highlight =
      landed >= 0 && leg?.first
        ? leg.b.cc
        : i === 0 && time < flash
          ? stops[0]?.cc
          : "";
    const age = landed >= 0 ? landed : time;
    const intensity = highlight
      ? ease(age / fadeIn) * (1 - ease((age - fadeIn - hold) / fadeOut))
      : 0;
    const arrivalPulse =
      time * 0.77 +
      (leg
        ? leg.travel * (travel ** 3 - 0.5 * travel ** 4) + Math.max(0, landed)
        : 0);
    const pins = leg ? [leg.a, leg.b] : stops;
    const active = [...new Map(pins.map((s) => [stopKey(s), s])).values()];
    const visited = [
      ...new Map(stops.slice(0, i).map((s) => [stopKey(s), s])).values(),
    ].filter((s) => !active.some((p) => stopKey(p) === stopKey(s)));
    return {
      leg,
      i,
      u,
      arrivalPulse,
      normal,
      progress,
      travel,
      elapsed,
      landed,
      phase,
      scale,
      opacity,
      card,
      count,
      highlight,
      intensity,
      overview,
      active,
      visited,
    };
  }
  return {
    stops,
    legs,
    duration,
    closing,
    frame,
    countries,
    destinations,
    center,
    total,
    km: legs.reduce((s, l) => s + l.route.km, 0),
  };
}
export type Film = ReturnType<typeof timeline>;
export function attitude(forward: V, normal: V, bank = 0) {
  const x = forward.clone().normalize();
  if (x.lengthSq() < 0.5)
    x.crossVectors(
      Math.abs(normal.y) > 0.99 ? new V(1, 0, 0) : north,
      normal,
    ).normalize();
  const z = x.clone().cross(normal).normalize();
  return new Quaternion()
    .setFromRotationMatrix(new Matrix4().makeBasis(x, z.clone().cross(x), z))
    .multiply(new Quaternion().setFromAxisAngle(new V(1, 0, 0), bank));
}
