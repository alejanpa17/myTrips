import { Vector3 as V } from "three";
import {
  arc,
  clamp,
  ease,
  mix,
  rad,
  unit,
  R,
  type Film,
} from "@/story/timeline";
type Leg = Film["legs"][number];
const pole = new V(0, 1, 0);
function eastAt(p: V) {
  const e = pole.clone().cross(p);
  return e.lengthSq() > 1e-10 ? e.normalize() : new V(1, 0, 0);
}
// Sample the critical-damping impulse response w² t exp(-wt) directly on
// the route. An analytic time offset compensates lag and adds a small lead.
// No state from earlier rendered frames participates in a seek.
export function follow(l: Leg, p: number, distance: number) {
  const n = l.route.at(p),
    v = new V();
  const speed = Math.max(1, l.route.km) / l.travel;
  const step = Math.min(0.028, (distance * R * 0.008) / speed);
  let total = 0;
  for (let k = 1; k <= 16; k++) {
    const t = k * 0.5,
      w = t * Math.exp(-t);
    v.addScaledVector(l.route.at(clamp(p + ((2.75 - t) * step) / l.travel)), w);
    total += w;
  }
  const offset = v
    .divideScalar(total)
    .sub(n)
    .clampLength(0, distance * 0.012);
  return n
    .addScaledVector(offset, ease(p * 12) * ease((1 - p) * 12))
    .normalize();
}
export function heading(l: Leg, p: number, distance: number) {
  const width = clamp(
    (distance * R * 0.025) / Math.max(0.001, l.route.km),
    0.00001,
    0.03,
  );
  const n = l.route.at(p),
    v = new V();
  for (let j = 1; j <= 6; j++) {
    const d = (width * j) / 3;
    v.addScaledVector(
      l.route.at(clamp(p + d)).sub(l.route.at(clamp(p - d))),
      Math.exp(-j * 0.55),
    );
  }
  return v.projectOnPlane(n).normalize();
}
// Compare chord length with road distance over a moving window. A winding
// section keeps the camera near the car, a long straight opens it gently.
function straightness(l: Leg, p: number) {
  if (l.route.km < 0.001) return 0;
  const a = clamp(p - 0.06),
    b = clamp(p + 0.06);
  const chord = l.route.at(a).distanceTo(l.route.at(b)) * R;
  return ease((chord / ((b - a) * l.route.km) - 0.78) / 0.22);
}
export function framing(
  film: Film,
  time: number,
  aspect: number,
  zoom: number,
  tilt: number,
  rotation: number,
) {
  const {
    leg,
    normal,
    i,
    progress,
    travel,
    finale: overview,
    elapsed,
  } = film.frame(time);
  const narrow = Math.min(1, aspect);
  const wide = aspect >= 1.45;
  const close = ease(overview / 3.65);
  const globe = wide ? 0.9 : aspect < 0.7 ? 0.87 : 0.65;
  const far = Math.sqrt(1 + 1 / (0.32492 * narrow * globe) ** 2) - 1;
  const fly = Math.sin(Math.PI * travel) ** 2;
  // Adjacent legs use a shared stop height, including air-to-road handoffs.
  const altitude = (l: Leg) =>
    l.air
      ? clamp(0.05 + l.route.km / 18500, 0.05, 0.255)
      : clamp(0.011 + l.route.km / 13500, 0.011, 0.036);
  const shared = (a: Leg, b: Leg) =>
    b ? Math.min(altitude(a), altitude(b)) : altitude(a);
  let center = normal.clone(),
    distance = 1.55,
    pitch = 0.38,
    east = eastAt(center);
  if (leg) {
    const from = shared(leg, film.legs[i - 1]),
      to = shared(leg, film.legs[i + 1]);
    const base = mix(from, to, ease(travel));
    const cruise =
      altitude(leg) *
      (leg.air
        ? 1.38 + Math.min(0.95, leg.route.km / 8000)
        : 1.045 + 0.075 * straightness(leg, progress));
    const beat = ease(elapsed / Math.max(0.001, leg.takeoff - leg.start));
    const breath =
      time < leg.takeoff
        ? Math.min(0.012, (leg.takeoff - leg.start) * 0.025) *
          Math.sin(beat * Math.PI) ** 2
        : 0;
    distance =
      (mix(base, cruise, fly) * (1 + breath)) / (zoom * Math.sqrt(narrow));
    pitch = (0.43 + (leg.air ? 0.055 : 0.12) * fly) * tilt;
    center = follow(leg, progress, distance);
    east = eastAt(center);
    if (leg.air) {
      const axis = leg.route.segments[0].axis,
        angle = leg.route.km / R;
      const start = eastAt(unit(leg.a)),
        b = unit(leg.b),
        end = start.clone().applyAxisAngle(axis, angle);
      const target = eastAt(b);
      const roll = Math.atan2(
        end.clone().cross(target).dot(b),
        target.dot(end),
      );
      east = start
        .applyAxisAngle(axis, angle * progress)
        .applyAxisAngle(normal, roll * ease(progress))
        .projectOnPlane(center)
        .normalize();
    }
    if (overview > 0) {
      const target = film.center
        .clone()
        .applyAxisAngle(
          pole,
          (overview - 4.5) * 0.009 + rotation * rad * Math.sin(close * Math.PI),
        );
      const d = Math.exp(mix(Math.log(distance), Math.log(far), close));
      const pan = (d - distance) / (far - distance);
      center = arc(center, target).at(pan);
      east = eastAt(center);
      distance = d;
      pitch *= 1 - close;
    } else if (!i && time < leg.takeoff) {
      east.applyAxisAngle(center, rotation * rad * 0.1 * (1 - beat));
    }
  }
  return {
    center,
    distance,
    pitch: clamp(pitch, 0, 0.9),
    east,
    fly,
    close,
    wide,
    shiftX: wide ? 0.2 * close : 0,
    shiftY: wide ? 0 : (aspect < 0.85 ? 0.114 : 0.133) * close,
  };
}

const reveals = new WeakMap<Leg, Map<string, number>>();
export function revealAmount(
  film: Film,
  time: number,
  aspect: number,
  zoom: number,
  tilt: number,
  fraction: number,
  altitude: number,
) {
  const { leg } = film.frame(time);
  if (!leg) return 1;
  const key = [aspect, zoom, tilt, fraction, altitude].join();
  let cache = reveals.get(leg);
  if (!cache) reveals.set(leg, (cache = new Map()));
  let entry: number = cache.get(key) ?? Infinity;
  if (entry === Infinity) {
    const b = unit(leg.b);
    function visible(t: number) {
      const { center, east, pitch, distance } = framing(
        film,
        t,
        aspect,
        zoom,
        tilt,
        0,
      );
      const { progress } = film.frame(t);
      if (1 - progress <= fraction) return true;
      const up = center.clone().cross(east);
      const eye = center
        .clone()
        .multiplyScalar(Math.cos(pitch))
        .addScaledVector(up, -Math.sin(pitch));
      const peak = leg.air
        ? Math.min(0.13, leg.route.km / 35000) *
          altitude *
          (leg.b.mode === "helicopter" ? 0.35 : 1)
        : 0;
      const focus = center
        .clone()
        .multiplyScalar(1 + peak * Math.sin(Math.PI * progress) ** 1.25);
      if (b.dot(focus.clone().addScaledVector(eye, distance)) < 1) return false;
      const diff = b.clone().sub(focus);
      const half = 0.32492 * (distance - diff.dot(eye));
      return (
        Math.abs(diff.dot(east)) < half * aspect &&
        Math.abs(diff.dot(eye.cross(east))) < half
      );
    }
    if (visible(leg.start)) entry = -1;
    else {
      let prev = leg.takeoff;
      entry = leg.landing;
      for (let j = 1; j <= 64; j++) {
        const t = leg.takeoff + (leg.travel * j) / 64;
        if (visible(t)) {
          entry = t;
          for (let k = 0; k < 8; k++) {
            const mid = (prev + entry) / 2;
            if (visible(mid)) entry = mid;
            else prev = mid;
          }
          break;
        }
        prev = t;
      }
    }
    cache.set(key, entry);
  }
  return entry < 0
    ? 1
    : ease((time - entry) / clamp(leg.landing - entry, 0.01, 0.6));
}
