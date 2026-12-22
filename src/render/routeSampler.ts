import { Vector3 as V } from "three";
import type { Film } from "@/story/timeline";
import { flightRadius } from "@/story/travel";
import type { Options } from "@/state/config";
import type { Globe } from "./globe";
// Reuse the scratch vector for immediate height queries. Callers retaining
// a point across another sample supply their own destination.
export function createRouteSampler(globe: Globe) {
  const scratch = new V();
  let leg: Film["legs"][number],
    gain = 0,
    distance = 0,
    origin = 1,
    destination = 1,
    arcSize = 0;
  function surface(p: V, target = scratch) {
    return globe.surface(p, gain, target);
  }
  function begin(active: typeof leg, o: Options, cameraDistance: number) {
    leg = active;
    gain = o.theme.relief;
    distance = cameraDistance;
    arcSize =
      Math.min(0.13, (leg?.route.km ?? 0) / 35000) *
      o.altitude *
      (leg?.b.mode === "helicopter" ? 0.35 : 1);
    origin = leg ? surface(leg.route.at(0, scratch)).length() : 1;
    destination = leg ? surface(leg.route.at(1, scratch)).length() : 1;
  }
  function along(t: number, target: V) {
    const p = leg.route.at(t, target);
    const ground = surface(p).length();
    const radius = leg.air
      ? Math.max(ground, flightRadius(origin, destination, t, arcSize))
      : ground + distance * 0.00065;
    return p.multiplyScalar(radius);
  }
  return {
    begin,
    along,
    surface,
    get arcSize() {
      return arcSize;
    },
  };
}
export type RouteSampler = ReturnType<typeof createRouteSampler>;
