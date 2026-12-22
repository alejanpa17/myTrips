import { get, set } from "idb-keyval";
import type { Sources } from "./config";
import type { Stop, Point } from "@/story/timeline";
import { valid } from "@/search/places";
const service = "https://routing.openstreetmap.de/routed-";
export const endpoints = {
  routing: service + "car",
  cycling: service + "bike",
  walking: service + "foot",
};
export function profile(mode: string) {
  if (mode === "walking") return "walking";
  if (mode === "bicycle") return "cycling";
  if (["car", "convertible", "camper", "motorcycle", "bus"].includes(mode))
    return "routing";
}
export const needsRoad = (s: Stop, i: number) =>
  i > 0 &&
  !!profile(s.mode) &&
  s.track === undefined &&
  s.pathSource !== "direct";
export function routeKey(a: Stop, b: Stop, s: Sources) {
  const kind = profile(b.mode)!;
  return JSON.stringify([
    "route-v1",
    kind,
    s[kind] || endpoints[kind],
    a.lon,
    a.lat,
    b.lon,
    b.lat,
  ]);
}
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
type Storage = {
  read: (key: string) => Promise<Point[] | undefined>;
  write: (key: string, value: Point[]) => Promise<void>;
};
const storage: Storage = {
  read: (key) => get(key),
  write: (key, value) => set(key, value),
};
export function routingClient(
  db = storage,
  request: typeof fetch = fetch,
  wait = sleep,
) {
  const active = new Map<string, Promise<Point[]>>();
  const memory = new Map<string, Point[]>();
  let queue = Promise.resolve(),
    earliest = 0;
  async function download(a: Stop, b: Stop, s: Sources, signal: AbortSignal) {
    const kind = profile(b.mode)!;
    const endpoint = new URL(
      (s[kind] || endpoints[kind]).replace("{key}", encodeURIComponent(s.key)),
    );
    const mode = kind === "routing" ? "driving" : kind;
    endpoint.pathname =
      endpoint.pathname.replace(/\/$/, "") +
      "/route/v1/" +
      mode +
      "/" +
      a.lon +
      "," +
      a.lat +
      ";" +
      b.lon +
      "," +
      b.lat;
    endpoint.searchParams.set("overview", "full");
    endpoint.searchParams.set("geometries", "geojson");
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted();
      const delay = earliest - Date.now();
      if (delay > 30000) throw Error("Provider cooldown");
      if (delay > 0) await wait(delay);
      signal.throwIfAborted();
      earliest = Date.now() + 1050;
      let response: Response | undefined;
      try {
        response = await request(endpoint, {
          credentials: "omit",
          referrerPolicy: "strict-origin",
          signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        });
      } catch {
        signal.throwIfAborted();
      }
      if (response?.ok) {
        const coordinates = (await response.json()).routes?.[0]?.geometry
          ?.coordinates;
        if (!Array.isArray(coordinates) || coordinates.length < 2)
          throw Error("Route unavailable");
        const points: Point[] = coordinates.map(([lon, lat]: number[]) => ({
          lon,
          lat,
        }));
        if (!points.every(valid)) throw Error("Invalid route");
        return points;
      }
      if (response && response.status !== 429 && response.status < 500) break;
      const retry = response?.headers.get("Retry-After");
      const until = retry
        ? Number.isFinite(+retry)
          ? Date.now() + 1000 * Number(retry)
          : Date.parse(retry)
        : 0;
      earliest = Math.max(
        earliest,
        until || 0,
        Date.now() + 1100 * 2 ** attempt,
      );
    }
    throw Error("Routing unavailable");
  }
  async function load(
    a: Stop,
    b: Stop,
    s: Sources,
    signal: AbortSignal,
    online: boolean,
  ) {
    const key = routeKey(a, b, s);
    if (memory.has(key)) return memory.get(key)!;
    const cached = await db.read(key).catch(() => undefined);
    if (cached?.length && cached.every(valid)) {
      memory.set(key, cached);
      return cached;
    }
    if (!online) throw Error("Offline");
    const points = await download(a, b, s, signal);
    memory.set(key, points);
    await db.write(key, points).catch(() => undefined);
    return points;
  }
  function route(
    a: Stop,
    b: Stop,
    s: Sources,
    signal: AbortSignal,
    online = true,
  ): Promise<Point[]> {
    if (b.track !== undefined) return Promise.resolve(b.track);
    if (!s.roads || !profile(b.mode))
      return Promise.reject(Error("Routing disabled"));
    const key = routeKey(a, b, s);
    const running = active.get(key);
    if (running)
      return running.catch((err) => {
        if (err?.name === "AbortError" && !signal.aborted)
          return route(a, b, s, signal, online);
        throw err;
      });
    const job = queue
      .then(() => load(a, b, s, signal, online))
      .finally(() => active.delete(key));
    active.set(key, job);
    queue = job.then(
      () => {},
      () => {},
    );
    return job;
  }
  return route;
}
export const road = routingClient();
export async function resolveRoads(
  stops: Stop[],
  s: Sources,
  signal: AbortSignal,
  progress: (n: number, total: number) => void,
) {
  const result = stops.slice();
  const total = stops.filter(needsRoad).length;
  let n = 0;
  for (const [i, b] of stops.entries()) {
    if (!needsRoad(b, i)) continue;
    signal.throwIfAborted();
    progress(++n, total);
    try {
      const track = await road(stops[i - 1], b, s, signal, navigator.onLine);
      result[i] = { ...b, track };
    } catch {
      signal.throwIfAborted();
    }
  }
  return result;
}
