import { CatmullRomCurve3, Vector3 as V } from "three";
import { clamp, mix, type Film } from "./timeline";
type Leg = Film["legs"][number];
// Resolve GNSS vertices by their cross-track deviation in Earth coordinates.
// Inserting exact retained stations into the ribbon prevents cutting switchbacks.
export function bends(leg: Leg, tolerance: number) {
  const seg = leg.route.segments;
  const pts = seg.map((s) => s.at(0));
  pts.push(seg.at(-1)!.at(1));
  const keep: number[] = [],
    todo = [[0, pts.length - 1]];
  const d = new V(),
    v = new V();
  while (todo.length) {
    const [a, b] = todo.pop()!;
    let max = tolerance * tolerance,
      k = -1;
    d.subVectors(pts[b], pts[a]);
    const square = d.lengthSq();
    for (let j = a + 1; j < b; j++) {
      v.subVectors(pts[j], pts[a]);
      const dist = v
        .addScaledVector(d, square ? -clamp(v.dot(d) / square) : 0)
        .lengthSq();
      if (dist > max) {
        max = dist;
        k = j;
      }
    }
    if (k >= 0) {
      keep.push(seg[k - 1].end / leg.route.km);
      todo.push([a, k], [k, b]);
    }
  }
  return keep.sort((a, b) => a - b);
}
export function cameraSpline(leg: Leg) {
  const count = leg.air ? 32 : clamp(leg.route.segments.length * 2, 64, 1024);
  const points = Array.from({ length: count + 1 }, (_, i) =>
    leg.route.at(i / count),
  );
  // Uniform arc-length samples permit deterministic seeks, including reversing tracks.
  return new CatmullRomCurve3(points, false, "catmullrom", 0.5);
}
export function flightRadius(a: number, b: number, t: number, peak: number) {
  return mix(a, b, t) + Math.sin(Math.PI * t) ** 1.25 * peak;
}
