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
export function timeline(stops: Stop[], pace = 1) {
  let duration = 0;
  const legs = stops.slice(1).map((b, i) => {
    const a = stops[i],
      air = flying(b.mode),
      track = !air && b.track?.length ? b.track : [];
    const route = path([a, ...track, b]);
    const seconds = (3.8 + Math.log1p(route.km / 300) * 1.25) / pace;
    const start = duration;
    duration += seconds;
    return { a, b, air, route, start, seconds };
  });
  function frame(time: number) {
    const i = Math.max(
        0,
        legs.findLastIndex((l) => l.start <= time),
      ),
      leg = legs[i];
    const u = leg ? clamp((time - leg.start) / leg.seconds) : 0;
    const t = clamp((u - 0.09) / 0.82);
    const progress = leg?.air ? ease(t) : t;
    const normal =
      leg?.route.at(progress) ?? unit(stops[0] ?? { lat: 30, lon: 5 });
    return { leg, i, u, progress, normal };
  }
  return {
    stops,
    legs,
    duration,
    frame,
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
