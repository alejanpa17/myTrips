import { perf } from "@/perf/perf";
import { Vector3 as V } from "three";
import { unitInto, clamp, ease, type Film } from "@/story/timeline";
import { createStory, labelPill } from "@/story/story";
import { revealAmount } from "./camera";
import type { Options } from "@/state/config";
import type { Frame, Pose } from "./sceneView";
import type { Pipeline } from "./pipeline";
import type { RouteSampler } from "./routeSampler";
import type { Globe } from "./globe";
export type City = {
  cc?: string;
  id?: string;
  name: string;
  lat: number;
  lon: number;
};
export function createLabels(
  { camera, overlay }: Pipeline,
  { flags, atlas }: Globe,
  { surface }: RouteSampler,
) {
  const normal = new V();
  const story = createStory(overlay, camera, surface, flags);
  return function drawLabels(
    film: Film,
    state: Frame,
    pose: Pose,
    time: number,
    o: Options,
    cities: City[],
    metrics?: Record<string, number>,
  ) {
    const { short, w, h, distance, orbit } = pose;
    const theme = o.theme,
      overview = state.finale;
    perf?.start("night lights");
    const lightCount = theme.lights ? Math.min(cities.length, 9000) : 0;
    overlay.begin(
      theme.route,
      film.stops.length,
      lightCount,
      perf?.fullOverlay,
    );
    const m = short / 720;
    if (lightCount) {
      for (let i = 0; i < lightCount; i++) {
        const city = cities[i];
        const p = unitInto(city, normal);
        if (p.dot(camera.position) <= 1) continue;
        if (metrics) metrics.projected++;
        const q = surface(p).project(camera);
        if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1) continue;
        const x = ((q.x + 1) * w) / 2,
          y = ((1 - q.y) * h) / 2;
        overlay.light(
          x / m,
          y / m,
          clamp(2 + 1 / distance, 2, 12),
          theme.lights,
        );
      }
    }
    perf?.end("night lights");
    perf?.start("story()");
    const occupied = story(
      film,
      state,
      o,
      orbit,
      revealAmount(
        film,
        time,
        camera.aspect,
        o.zoom,
        o.pitch,
        o.reveal,
        o.altitude,
      ),
    );
    perf?.end("story()");
    perf?.start("label layout");
    function label(stop: City, nation = false) {
      const n = unitInto(stop, normal);
      if (n.dot(camera.position) <= surface(n).length()) return;
      if (metrics && !nation) metrics.projected++;
      const q = surface(n).project(camera);
      const x = ((q.x + 1) * w) / 2,
        y = ((1 - q.y) * h) / 2;
      if (x < 0 || x > w || y < 0 || y > h) return;

      const fade = ease(Math.min(x, w - x, y, h - y) / (25 * m));
      const name = nation ? stop.name.toUpperCase() : stop.name;
      if (metrics && !nation) metrics.labels++;
      const pill = labelPill(
        overlay,
        flags,
        theme,
        name,
        stop.cc ?? stop.id ?? "",
        nation ? 16 : 15,
        300,
      );
      if (
        x > (pill.width * m) / 2 &&
        x < w - (pill.width * m) / 2 &&
        !occupied.some(
          ([a, b, c, height]) =>
            Math.abs(a - x) < ((c + pill.width + 12) * m) / 2 &&
            Math.abs(b - y) < ((height + pill.height + 10) * m) / 2,
        )
      ) {
        occupied.push([x, y, pill.width, pill.height]);
        pill.paint(x / m, y / m, fade * 0.9);
      }
    }
    if (o.nations && !overview)
      for (const s of atlas.nations)
        if (s.rank <= 3 || distance < 0.75) label(s, true);
    if (o.cities && !overview)
      for (
        let j = 0;
        j < Math.min(cities.length, distance > 0.5 ? 65 : 1200);
        j++
      ) {
        const s = cities[j];
        if (!film.stops.some((p) => p.name === s.name && p.cc === s.cc))
          label(s, false);
      }
    perf?.end("label layout");
  };
}
