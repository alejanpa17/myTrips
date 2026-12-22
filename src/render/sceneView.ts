import { perf } from "@/perf/perf";
import { Vector3 as V } from "three";
import { unitInto, rad, mix, ease, type Film } from "@/story/timeline";
import { framing } from "./camera";
import type { Options } from "@/state/config";
import type { Pipeline } from "./pipeline";
import type { Globe } from "./globe";
import type { RouteSampler } from "./routeSampler";
export type Frame = ReturnType<Film["frame"]>;
export type Orbit = { lat: number; lon: number; distance: number };
const effectKeys = [
  "focus",
  "tilt",
  "blur",
  "bloom",
  "vignette",
  "ao",
] as const;
export function createSceneView(
  { camera, back, sun, effects }: Pipeline,
  globe: Globe,
  sampler: RouteSampler,
) {
  const { map } = globe;
  const vehicle = new V(),
    east = new V(),
    up = new V(),
    offset = new V(),
    focus = new V(),
    picked = new V(),
    north = new V(0, 1, 0);
  const pose = {
    vehicle,
    east,
    up,
    distance: 0,
    scale: 0,
    orbit: false,
    short: 0,
    w: 0,
    h: 0,
  };
  const visited: string[] = [],
    highlight = [""];
  return function update(
    film: Film,
    state: Frame,
    time: number,
    o: Options,
    w: number,
    h: number,
    orbit?: Orbit,
  ) {
    const { leg, normal, i, progress, finale: overview } = state;
    const theme = o.theme,
      short = Math.min(w, h);
    perf?.start("framing");
    const view = framing(
      film,
      time,
      camera.aspect,
      o.zoom,
      o.pitch,
      o.rotation,
    );
    perf?.end("framing");
    const distance = orbit?.distance ?? view.distance;
    const { fly } = view;
    sampler.begin(leg, o, distance);
    if (leg) sampler.along(progress, vehicle);
    else vehicle.copy(normal);
    const center = orbit ? unitInto(orbit, picked) : view.center;
    if (orbit) east.crossVectors(north, center).normalize();
    else east.copy(view.east);
    up.crossVectors(center, east);
    const pitch = orbit ? 0 : view.pitch;
    offset
      .copy(center)
      .multiplyScalar(Math.cos(pitch))
      .addScaledVector(up, -Math.sin(pitch));
    sampler.surface(center, focus);
    if (leg && !orbit)
      focus.setLength(mix(vehicle.length(), focus.length(), view.close));
    const shiftX = orbit ? 0 : view.shiftX,
      shiftY = orbit ? 0 : view.shiftY;
    camera.setViewOffset(w, h, w * shiftX, h * shiftY, w, h);
    back.material.uniforms.shift.value.set(shiftX, -shiftY);
    camera.position.copy(focus).addScaledVector(offset, distance);
    camera.up.copy(up).applyAxisAngle(offset, orbit ? 0 : -0.035 * fly);
    camera.near = distance * 0.04;
    camera.far = distance + 3;
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const span = 2 * Math.tan((camera.fov * rad) / 2);
    back.material.uniforms.span.value.set(span * camera.aspect, span);
    back.material.uniforms.basis.value.setFromMatrix4(camera.matrixWorld);
    sun.position
      .copy(center)
      .addScaledVector(up, Math.cos(theme.sun * rad))
      .addScaledVector(east, Math.sin(theme.sun * rad))
      .normalize();
    map.uniforms.lightDir.value.copy(sun.position);
    perf?.start("map.update");
    const count = Math.min(film.stops.length, i + 1 + Number(progress >= 1));
    visited.length = count;
    for (let j = 0; j < count; j++) visited[j] = film.stops[j].cc;
    highlight[0] = state.highlight;
    map.update(
      o,
      visited,
      overview > 1.6 ? film.countries : highlight,
      orbit
        ? 0
        : overview > 1.6
          ? ease((overview - 1.6) / 1.25)
          : state.intensity * (1 - ease((overview - 1.15) / 0.45)),
      time,
      center,
      east,
      up,
      distance,
      globe.relief,
    );
    perf?.end("map.update");
    for (const k of effectKeys) effects[k].value = theme[k];
    effects.direction.value.set(0, 0);
    pose.scale = (span * vehicle.distanceTo(camera.position) * short) / h;
    pose.distance = distance;
    pose.orbit = !!orbit;
    pose.short = short;
    pose.w = w;
    pose.h = h;
    return pose;
  };
}
export type Pose = ReturnType<ReturnType<typeof createSceneView>>;
