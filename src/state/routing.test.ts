import { test, expect, vi } from "vitest";
import { routingClient, profile } from "./routing";
import { sample, type Point } from "@/story/timeline";
import { sources } from "./config";
const [a, start] = sample;
const b = { ...start, mode: "car" };
const settings = { ...sources, roads: true };
const signal = new AbortController().signal;
const line = [
  { lon: 1, lat: 2 },
  { lon: 3, lat: 4 },
];
const result = () =>
  Response.json({
    routes: [
      {
        geometry: {
          coordinates: [
            [1, 2],
            [3, 4],
          ],
        },
      },
    ],
  });
function store() {
  const data = new Map<string, Point[]>();
  return {
    read: async (key: string) => data.get(key),
    write: async (key: string, value: Point[]) => {
      data.set(key, value);
    },
  };
}
test("routing shares in-flight work, reloads offline, and separates profiles and endpoints", async () => {
  const fetcher = vi.fn(async () => result()),
    db = store(),
    load = routingClient(db, fetcher, async () => {});
  await Promise.all([
    load(a, b, settings, signal),
    load(a, b, settings, signal),
  ]);
  const reload = routingClient(db, fetcher, async () => {});
  expect(await reload(a, b, settings, signal, false)).toEqual(line);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await reload(a, { ...b, mode: "walking" }, settings, signal);
  await reload(
    a,
    b,
    { ...settings, routing: "https://router.invalid" },
    signal,
  );
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(
    [
      "car",
      "bus",
      "convertible",
      "camper",
      "motorcycle",
      "walking",
      "bicycle",
      "train",
    ].map(profile),
  ).toEqual([
    "routing",
    "routing",
    "routing",
    "routing",
    "routing",
    "walking",
    "cycling",
    undefined,
  ]);
});
test("GPS takes priority and direct fallback never contacts the provider", async () => {
  const fetcher = vi.fn(async () => result()),
    load = routingClient(store(), fetcher);
  expect(await load(a, { ...b, track: line }, settings, signal)).toEqual(line);
  expect(await load(a, { ...b, track: [] }, settings, signal)).toEqual([]);
  await expect(load(a, b, sources, signal)).rejects.toThrow();
  await expect(load(a, b, settings, signal, false)).rejects.toThrow();
  expect(fetcher).not.toHaveBeenCalled();
});
test("each profile sends only the coordinate pair and route options to its own service", async () => {
  const requests: URL[] = [];
  const load = routingClient(
    store(),
    async (url) => {
      requests.push(new URL(String(url)));
      return result();
    },
    async () => {},
  );
  const custom = {
    ...settings,
    routing: "https://example.invalid/car",
    cycling: "https://example.invalid/bike",
    walking: "https://example.invalid/foot",
    key: "unused",
  };
  for (const mode of ["bus", "bicycle", "walking"])
    await load(a, { ...b, mode }, custom, signal);
  const pair = `${a.lon},${a.lat};${b.lon},${b.lat}`;
  expect(requests.map((url) => url.pathname)).toEqual([
    "/car/route/v1/driving/" + pair,
    "/bike/route/v1/cycling/" + pair,
    "/foot/route/v1/walking/" + pair,
  ]);
  for (const url of requests)
    expect(Object.fromEntries(url.searchParams)).toEqual({
      overview: "full",
      geometries: "geojson",
    });
});
test("rate limits back off and only successful geometry enters the cache", async () => {
  const wait = vi
      .fn<(ms: number) => Promise<void>>()
      .mockResolvedValue(undefined),
    fetcher = vi
      .fn(async () => result())
      .mockResolvedValueOnce(
        new Response("", { status: 429, headers: { "retry-after": "3" } }),
      );
  const load = routingClient(store(), fetcher, wait);
  expect(await load(a, b, settings, signal)).toEqual(line);
  expect(wait.mock.calls[0][0]).toBeGreaterThan(2850);
  expect(fetcher).toHaveBeenCalledTimes(2);
});
