import type { Country } from "@/render/atlas";
import type { Point } from "@/story/timeline";

// PMTiles paths have already been split at the antimeridian and unprojected
// into the 4096 x 2048 equirectangular atlas. Even-odd fill preserves holes.
export function countryLookup(nations: Country[]) {
  const bounds = nations.map(({ paths }) =>
    paths.map((path) => {
      let left = Infinity,
        top = Infinity,
        right = -Infinity,
        bottom = -Infinity;
      for (let i = 0; i < path.length; i += 2) {
        left = Math.min(left, path[i]);
        right = Math.max(right, path[i]);
        top = Math.min(top, path[i + 1]);
        bottom = Math.max(bottom, path[i + 1]);
      }
      return { left, top, right, bottom, path };
    }),
  );
  const codes = new Set(nations.map((n) => n.id));
  return (p: Point & { cc?: string; code?: string }) => {
    const x = (p.lon / 360 + 0.5) * 4096,
      y = (0.5 - p.lat / 180) * 2048;
    const found = nations.find((_, i) => {
      let inside = false;
      for (const { left, top, right, bottom, path } of bounds[i]) {
        if (x < left || x > right || y < top || y > bottom) continue;
        for (let j = 0, k = path.length - 2; j < path.length; k = j, j += 2) {
          const a = path[j + 1],
            b = path[k + 1];
          if (
            a > y !== b > y &&
            x < path[j] + ((path[k] - path[j]) * (y - a)) / (b - a)
          )
            inside = !inside;
        }
      }
      return inside;
    });
    // An airport's registered ISO code resolves border and reclaimed-land ambiguity.
    const cc = p.cc?.toUpperCase();
    if (cc && codes.has(cc) && (p.code || !found)) return cc;
    return found && /^[A-Z]{2}$/.test(found.id) ? found.id : "";
  };
}
