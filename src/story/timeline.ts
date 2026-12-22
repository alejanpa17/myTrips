import { Vector3 as V, Quaternion, Matrix4 } from "three";
export type Point = { lat: number; lon: number };
export type Stop = Point & {
  name: string;
  cc: string;
  code?: string;
  date?: string;
  mode: string;
  track?: Point[];
  pathSource?: "road" | "direct";
  vehicle?: Partial<{
    paint: string;
    scale: number;
    altitude: number;
    contrails: boolean;
    vehicleFade: number;
  }>;
};
export const R = 6371,
  rad = Math.PI / 180;
export const clamp = (n: number, min = 0, max = 1) =>
  Math.min(max, Math.max(min, n));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => clamp(t) ** 2 * (3 - 2 * clamp(t)); // cubic Bezier (0,0,1,1)
export function unit(point: Point) {
  return unitInto(point, new V());
}
export function unitInto({ lat, lon }: Point, target: V) {
  const c = Math.cos(lat * rad);
  return target.set(
    Math.sin(lon * rad) * c,
    Math.sin(lat * rad),
    Math.cos(lon * rad) * c,
  );
}
export function geo(p: V, target: Point = { lat: 0, lon: 0 }): Point {
  target.lat = Math.asin(clamp(p.y, -1, 1)) / rad;
  target.lon = Math.atan2(p.x, p.z) / rad;
  return target;
}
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
    at: (u: number, target = new V()) =>
      u <= 0
        ? target.copy(a)
        : u >= 1
          ? target.copy(b)
          : target.copy(a).applyAxisAngle(axis, angle * u),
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
  function at(t: number, target?: V) {
    const d = km * clamp(t);
    let l = 0,
      r = segments.length - 1;
    while (l < r) {
      const m = (l + r) >> 1;
      if (segments[m].end < d) l = m + 1;
      else r = m;
    }
    const seg = segments[l];
    return seg.at(seg.km ? 1 - (seg.end - d) / seg.km : 0, target);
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
export const defaultTiming = { fadeIn: 0.2, hold: 2.5, fadeOut: 0.4 };
export type Timing = typeof defaultTiming;
export const stopKey = (s: Stop) =>
  [s.lat.toFixed(5), s.lon.toFixed(5)].join(",");
export const distanceUnits = (km: number, miles = false) =>
  Math.round(miles ? km / 1.609344 : km);
export const formatUnits = (value: number, miles = false) =>
  Math.round(value).toLocaleString("en-US") + (miles ? " mi" : " km");
export const defaultMotion = {
  pace: 10,
  minLeg: 0.1,
  maxLeg: 5,
  transition: 0.1,
  intro: 0.35,
  outro: 3,
  vehicleFade: 0.1,
  fps: 30,
  burst: "strong" as "off" | "subtle" | "strong",
  highlight: defaultTiming,
};
type Motion = typeof defaultMotion;
export function legDuration(km: number, air: boolean, motion: Motion) {
  const seconds = air
    ? 4.45 + 1.37 * Math.log1p(km / 300)
    : 5 + 3.25 * Math.log1p(km / 45);
  return clamp(
    seconds / motion.pace,
    motion.minLeg,
    Math.max(motion.minLeg, motion.maxLeg),
  );
}
// Integrate a smooth velocity ramp at the ends, preserving constant road speed at cruise.
function roadProgress(t: number): number {
  const r = 0.08;
  if (t > 1 - r) return 1 - roadProgress(1 - t);
  if (t >= r) return (t - r / 2) / (1 - r);
  const x = t / r;
  return (r * x * x * x * (1 - x / 2)) / (1 - r);
}
export function timeline(
  input: Stop[],
  options: Partial<Motion> = {},
  locate?: (p: Stop) => string,
) {
  const motion = { ...defaultMotion, ...options };
  const timing = motion.highlight;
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
    const takeoff =
      start + (i === 0 ? motion.intro : Math.max(0.1, motion.transition));
    const travel = legDuration(route.km, air, motion);
    const landing = takeoff + travel;
    const first = !!b.cc && !visits.has(b.cc);
    if (first) visits.set(b.cc, landing);
    duration = landing;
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
  // A phase occupies the encoded frames whose timestamps fall in its interval.
  // Round cumulative boundaries once, never the individual durations.
  const fps = motion.fps;
  const boundary = (seconds: number) =>
    Math.max(0, Math.ceil(seconds * fps - 1e-8));
  const frameCount = legs.length ? boundary(closing + motion.outro) : 0;
  duration = frameCount / fps;
  // With no overview, seeking to the end holds the final travel frame.
  const endTime =
    motion.outro === 0 && frameCount ? (frameCount - 1) / fps : duration;
  type SegmentKind = "intro" | "travel" | "transition" | "overview";
  const segments: {
    kind: SegmentKind;
    legIndex: number;
    first: number;
    frames: number;
  }[] = [];
  let first = 0;
  function segment(kind: SegmentKind, legIndex: number, end: number) {
    if (end > first)
      segments.push({ kind, legIndex, first, frames: end - first });
    first = end;
  }
  legs.forEach((leg, i) => {
    segment(i ? "transition" : "intro", i, boundary(leg.takeoff));
    segment("travel", i, boundary(leg.landing));
  });
  segment("overview", legs.length - 1, frameCount);
  function position(t: number, nearest = false) {
    const index = clamp(
      nearest ? Math.round(t * fps) : Math.floor(t * fps + 1e-8),
      0,
      frameCount,
    );
    const frameIndex = Math.min(index, Math.max(0, frameCount - 1));
    return {
      time: index / fps,
      renderTime: frameIndex / fps,
      frameIndex,
      segment: segments.findLast((s) => s.first <= frameIndex),
    };
  }
  const events = [...visits.entries()];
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
  if (points.length) {
    const far = (a: V) =>
      points.reduce((best, p) => (p.dot(a) < best.dot(a) ? p : best));
    const a = far(center),
      span = arc(a, far(a));
    center = span.at(0.5);
    let radius = span.km / 2;
    for (const p of points) {
      const separation = arc(center, p);
      if (separation.km > radius) {
        radius = (separation.km + radius) / 2;
        center = separation.at(1 - radius / separation.km);
      }
    }
  }
  // Every phase samples an absolute time. Only the overview stretches the
  // closing choreography. Landing effects keep running in real seconds.
  function introPhase(time: number) {
    return sampleFrame(time, 0, "opening");
  }
  function transitionPhase(time: number, i: number) {
    return sampleFrame(time, i, "transition", legs[i - 1]);
  }
  function legPhase(time: number, i: number) {
    const leg = legs[i];
    const result = sampleFrame(time, i, "travel", legs[i - 1]);
    const moving = time - leg.takeoff;
    const opacity = ease(
      moving / (leg.b.vehicle?.vehicleFade ?? motion.vehicleFade),
    );
    result.opacity = opacity;
    result.scale = opacity > 0 ? 0.85 + 0.15 * opacity : 0;
    result.pulse = Math.sin(Math.PI * clamp(moving / 0.42)) ** 2;
    return result;
  }
  function overviewPhase(time: number, i: number) {
    const result = sampleFrame(time, i, "overview", legs[i]);
    result.overview = Math.max(0, time - closing);
    result.finale =
      motion.outro > 0 ? (result.overview * 7.5) / motion.outro : 0;
    return result;
  }
  function frame(time: number) {
    time = clamp(time, 0, endTime);
    const i = Math.max(
        0,
        legs.findLastIndex((l) => l.start <= time),
      ),
      leg = legs[i];
    if (!leg) return sampleFrame(time, i, "idle");
    if (time >= closing) return overviewPhase(time, i);
    if (time >= leg.takeoff) return legPhase(time, i);
    return i ? transitionPhase(time, i) : introPhase(time);
  }

  function sampleFrame(
    time: number,
    i: number,
    phase: "idle" | "opening" | "transition" | "travel" | "overview",
    arrival?: (typeof legs)[number],
  ) {
    const leg = legs[i];
    const elapsed = leg ? time - leg.start : 0;
    const u = leg ? clamp(elapsed / leg.seconds) : 0;
    const travel = leg ? clamp((time - leg.takeoff) / leg.travel) : 0;
    const progress = leg?.air ? ease(travel) : roadProgress(travel);
    const normal =
      leg?.route.at(progress) ?? unit(stops[0] ?? { lat: 30, lon: 5 });
    // Each touchdown starts the next chapter. Effects from the preceding
    // chapter keep their own clocks and never delay subsequent movement.
    const landed = arrival ? time - arrival.landing : -1;
    const outgoing = arrival && landed < 0.1 - 1e-9 ? arrival : undefined;
    const shrink = outgoing ? 1 - ease(landed / 0.1) : 0;
    const distanceAlpha =
      ease(landed / 0.12) * (1 - ease((landed - 0.9) / 0.3));
    const count = ease(landed / 0.3);
    const force =
      motion.burst === "off" ? 0 : motion.burst === "strong" ? 1 : 0.5;
    const burst = force * ease(landed / 0.1) * (1 - ease((landed - 0.1) / 0.4));
    const ring = landed >= 0 ? force * (1 - clamp(landed / 0.5)) ** 2 : 0;
    // Never carry an earlier country over a return landing.
    const event = events.findLast(
      ([, start]) => start <= time && start >= (arrival?.landing ?? 0),
    );
    const remaining = leg && time < closing ? leg.landing - time : Infinity;
    const age = event ? time - event[1] : Infinity;
    const highlight = event && age < flash ? event[0] : "";
    const intensity = highlight
      ? ease(age / fadeIn) *
        (1 - ease((age - fadeIn - hold) / fadeOut)) *
        ease(remaining / Math.min(0.4, fadeOut))
      : 0;
    const markers = leg ? [leg.a, leg.b] : stops;
    const active = [...new Map(markers.map((s) => [stopKey(s), s])).values()];
    const visited = [
      ...new Map(stops.slice(0, i).map((s) => [stopKey(s), s])).values(),
    ].filter((s) => !active.some((p) => stopKey(p) === stopKey(s)));
    return {
      leg,
      i,
      u,
      arrival,
      outgoing,
      shrink,
      burst,
      ring,
      pulse: 0,
      normal,
      progress,
      travel,
      elapsed,
      landed,
      phase,
      scale: 0,
      opacity: 0,
      distanceAlpha,
      count,
      highlight,
      intensity,
      overview: 0,
      finale: 0,
      active,
      visited,
    };
  }
  return {
    stops,
    legs,
    duration,
    closing,
    frameCount,
    fps,
    segments,
    position,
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
