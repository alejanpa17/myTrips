import { lookup, shardId } from "./gazetteer";
import { type Place, stopOf } from "./places";
import type { Point } from "@/story/timeline";

let base: string;
let firstInstall: Cache | undefined;
async function resource(file: string) {
  const url = new URL(file, base);
  const cached = await firstInstall?.match(url, { ignoreVary: true });
  if (cached) return cached;
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (firstInstall && response.ok && file.startsWith("villages/"))
    await firstInstall.put(url, response.clone()).catch(() => {});
  return response;
}
async function compressed(file: string) {
  const response = await resource(file);
  if (!response.ok || !response.body) throw Error(file);
  // Static hosts may already decode .gz when sending Content-Encoding.
  const data = await response.blob();
  const start = new Uint8Array(await data.slice(0, 2).arrayBuffer());
  return start[0] === 31 && start[1] === 139
    ? new Response(
        data.stream().pipeThrough(new DecompressionStream("gzip")),
      ).text()
    : data.text();
}
let directory: ReturnType<typeof lookup>;
const cache = new Map<number, Promise<string>>();
function villageFile(q: string) {
  const id = shardId(q);
  const existing = cache.get(id);
  if (existing) return existing;
  if (cache.size >= 6) cache.delete(cache.keys().next().value!);
  const load = compressed("villages/" + id + ".gz")
    .then((s) => "\n" + s)
    .catch(() => {
      cache.delete(id);
      return "";
    });
  cache.set(id, load);
  return load;
}
let latestQuery = 0;

self.onmessage = async ({
  data,
}: {
  data: {
    base?: string;
    cacheName?: string;
    id: number;
    values: string[];
    previous?: Point;
    bulk: boolean;
  };
}) => {
  const { id, values, bulk } = data;
  try {
    if (data.base) {
      base = data.base;
      if (data.cacheName) firstInstall = await caches.open(data.cacheName);
      const [metadata, cities, planes] = await Promise.all([
        resource("places.json").then((r) => r.json()),
        compressed("cities.tsv.gz"),
        compressed("airports.json.gz"),
      ]);
      directory = lookup({ metadata, cities, airports: JSON.parse(planes) });
      self.postMessage({ cities: directory.cities });
      return;
    }
    if (!bulk) latestQuery = id;
    let previous = data.previous;
    const lists: Place[][] = [];
    for (const value of values) {
      let list = directory.find(value, previous);
      const q = directory.villagePrefix(value, list);
      if (q) {
        if (!bulk) self.postMessage({ id, lists: [list], partial: true });
        const text = await villageFile(q);
        if (!bulk && id !== latestQuery) return;
        if (text) list = directory.find(value, previous, text);
      }
      lists.push(list);
      if (list.length) previous = stopOf(list[0]);
    }
    self.postMessage({ id, lists });
  } catch {
    self.postMessage({ id, error: true });
  }
};
