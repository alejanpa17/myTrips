import { perf } from "@/perf/perf";
import * as T from "three";
import { Vector3 as V } from "three";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { unitInto, clamp, mix, ease, type Film } from "@/story/timeline";
import { bends } from "@/story/travel";
import type { Options } from "@/state/config";
import type { Frame, Pose } from "./sceneView";
import type { Pipeline } from "./pipeline";
import type { RouteSampler } from "./routeSampler";
type Leg = Film["legs"][number];
const straight: number[] = [];
const signs = [-1, 1];
export function createRouteLines(
  { scene, camera }: Pipeline,
  { along, surface }: RouteSampler,
) {
  let lineIndex = 0;
  const lines: Line2[] = [];
  function line(
    points: V[],
    color: string,
    width: number,
    opacity: number,
    farSide = false,
  ) {
    if (points.length < 2) return;
    let l = lines[lineIndex];
    if (!l) {
      l = new Line2(
        new LineGeometry(),
        new LineMaterial({ transparent: true, depthWrite: false }),
      );
      l.frustumCulled = false;
      scene.add(l);
      lines.push(l);
    }
    l.visible = true;
    l.renderOrder = lineIndex++ * 0.001;
    const m = l.material;
    m.depthFunc = farSide ? T.GreaterDepth : T.LessEqualDepth;
    m.toneMapped = false;
    m.color.set(color);
    m.linewidth = width;
    m.opacity = opacity;
    const n = points.length - 1;
    // Keep storage across small changes in the number of visible turns.
    const capacity = l.geometry.getAttribute("instanceStart")?.count ?? 0;
    if (capacity < n) {
      l.geometry.dispose();
      const size = Math.max(n, capacity * 2);
      l.geometry = new LineGeometry().setPositions(
        new Float32Array((size + 1) * 3),
      );
    }
    l.geometry.instanceCount = n;
    const a = l.geometry.getAttribute("instanceStart"),
      b = l.geometry.getAttribute("instanceEnd");
    for (let j = 0; j < n; j++) {
      const p = points[j],
        q = points[j + 1];
      a.setXYZ(j, p.x, p.y, p.z);
      b.setXYZ(j, q.x, q.y, q.z);
    }
    a.needsUpdate = b.needsUpdate = true;
  }
  const turns = new WeakMap<Film["legs"][number], Map<number, number[]>>();
  const normal = new V(),
    pool: V[] = [],
    path: V[] = [],
    samples: number[] = [],
    heights: number[] = [],
    offset: V[] = [];
  let distance = 0,
    short = 0;
  function stations(routeLeg: Leg) {
    if (routeLeg.air || routeLeg.route.segments.length < 2) return straight;
    const bucket = Math.round(Math.log2(distance / short));
    if (!turns.has(routeLeg)) turns.set(routeLeg, new Map());
    const lod = turns.get(routeLeg)!;
    if (!lod.has(bucket)) lod.set(bucket, bends(routeLeg, 2 ** bucket * 0.35));
    return lod.get(bucket)!;
  }
  // Preserve the projected path while separating its depth from the
  // interpolated terrain mesh. Never bring a far-side path through Earth.
  const ribbon = (p: V) => {
    if (p.dot(camera.position) > p.lengthSq())
      p.lerp(camera.position, 0.032 * (1 - ease(distance / 0.36)));
    return p;
  };
  // Each line copies its positions before the next stroke reuses the buffer.
  function point(i: number) {
    return pool[i] ?? (pool[i] = new V());
  }
  function steps(
    count: number,
    a: number,
    b: number,
    corners: number[],
    history: boolean,
  ) {
    samples.length = count + 1;
    for (let k = 0; k <= count; k++)
      samples[k] = history ? k / count : mix(a, b, k / count);
    for (const t of corners) if (history || (t > a && t < b)) samples.push(t);
    if (corners.length) samples.sort((x, y) => x - y);
  }
  function points(leg: Leg, a: number, b: number, count: number) {
    steps(count, a, b, stations(leg), false);
    path.length = samples.length;
    for (let i = 0; i < samples.length; i++)
      path[i] = along(samples[i], point(i));
    if (leg.air) return path;
    // Smooth relief across the width of the stroke while retaining the
    // exact horizontal position of every switchback and both endpoints.
    for (let j = 0; j < path.length; j++) heights[j] = path[j].length();
    for (let j = 1; j < path.length - 1; j++) {
      const r = Math.min(j, path.length - j - 1, 4);
      let sum = 0;
      for (let k = -r; k <= r; k++)
        sum += heights[j + k] * (r + 1 - Math.abs(k));
      path[j].setLength(sum / (r + 1) ** 2);
    }
    for (const p of path) ribbon(p);
    return path;
  }
  function historyLine(film: Film, nLegs: number, altitude: number) {
    let len = 0;
    for (let j = 0; j < nLegs; j++) {
      const previous = film.legs[j];
      const count = clamp(Math.round(previous.route.km / 70), 24, 288);
      steps(count, 0, 1, stations(previous), true);
      for (const t of samples) {
        const n = previous.route.at(t, normal);
        const p = surface(n, point(len)).addScaledVector(
          n,
          previous.air
            ? Math.sin(Math.PI * t) ** 1.25 *
                Math.min(0.13, previous.route.km / 35000) *
                (previous.b.mode === "helicopter" ? 0.35 : 1) *
                (previous.b.vehicle?.altitude ?? altitude)
            : distance * 0.00065,
        );
        path[len++] = previous.air ? p : ribbon(p);
      }
    }
    path.length = len;
    return path;
  }
  return function update(
    film: Film,
    state: Frame,
    pose: Pose,
    o: Options,
    projectOptions: Options,
  ) {
    const { leg, i, progress, finale: overview } = state;
    const { scale, orbit } = pose;
    distance = pose.distance;
    short = pose.short;
    const theme = o.theme;
    perf?.start("lines");
    lineIndex = 0;
    if (leg) {
      const completed = state.phase === "overview";
      // Keep completed legs in the same scene as the active subject.
      if (i > 0 || completed) {
        const history = historyLine(
          film,
          completed ? film.legs.length : i,
          projectOptions.altitude,
        );
        const bright = ease(overview / 0.7);
        // Trace the hidden portions through the globe for round-the-world trips.
        if (
          overview > 2 &&
          film.destinations.some(
            (p) => unitInto(p, normal).dot(camera.position) < 1,
          )
        )
          line(history, theme.route, short * 0.005, ease(overview - 2), true);
        line(history, "#562609", short * (0.008 + 0.005 * bright), 0.42);
        line(
          history,
          theme.route,
          short * (0.006 + 0.004 * bright),
          0.5 + 0.3 * bright,
        );
      }
      const resolution = leg.air
        ? 144
        : clamp(Math.ceil(leg.route.km / (distance * 8)), 256, 1600);
      if (!completed && progress > 0) {
        const pts = points(leg, 0, progress, resolution);
        line(pts, "#522709", short * 0.014, 0.53);
        line(pts, theme.route, short * 0.0105, 0.86);
        const head = points(leg, progress * 0.78, progress, 36);
        line(head, theme.route, short * 0.011, 1);
        line(head, "#ffecac", short * 0.003, 0.92);
        line(
          points(leg, progress * 0.998, progress, 2),
          "#fff5ce",
          short * 0.016,
          1,
        );
      }
      if (o.contrails && leg.air && progress > 0 && progress < 1 && !orbit) {
        const tail = points(leg, Math.max(0, progress - 0.12), progress, 26);
        const side = leg.route.segments[0].axis;
        offset.length = tail.length;
        for (const sign of signs) {
          for (let j = 0; j < tail.length; j++)
            (offset[j] ?? (offset[j] = new V()))
              .copy(tail[j])
              .addScaledVector(side, scale * sign * 0.026);
          line(
            offset,
            "#ffffff",
            short * 0.0025,
            0.54 *
              state.opacity *
              ease(progress / 0.035) *
              (1 - ease((progress - 0.92) / 0.08)),
          );
        }
      }
    }
    for (let j = lineIndex; j < lines.length; j++) lines[j].visible = false;
    perf?.end("lines");
  };
}
