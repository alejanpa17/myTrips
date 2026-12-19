import { type Point, type Stop, clamp } from "./timeline";
import type { Sources } from "./config";
type Row = [string, string, number, number, string, string, string];
export type Place = Stop & { description?: string };
export const region = new Intl.DisplayNames(["en"], { type: "region" });
export function country(cc: string) {
  return /^[A-Z]{2}$/.test(cc) ? (region.of(cc) ?? cc) : "Custom location";
}
function fold(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim();
}
export function valid(p: Point) {
  return (
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lon) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lon) <= 180
  );
}
export function lookup(rows: Row[]) {
  const index = rows.map(([name, cc, lat, lon, iata, icao, alt]) => {
    const place: Place = {
      name,
      cc,
      lat,
      lon,
      code: iata || icao,
      description: icao || iata ? alt : undefined,
      mode: "plane",
    };
    return {
      place,
      name: fold(name),
      codes: [iata.toLowerCase(), icao.toLowerCase()],
      alt: fold(alt),
    };
  });
  const cities = index.filter((r) => !r.place.code).map((r) => r.place);
  const direct = new Map<string, Place[]>();
  const recent = new Map<string, Place[]>();
  for (const { codes, place } of index)
    for (const code of codes)
      if (code) direct.set(code, [...(direct.get(code) ?? []), place]);
  function find(value: string): Place[] {
    const q = fold(value);
    if (!q) return [];
    const coords = q.match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if (coords) {
      const p = {
        lat: +coords[1],
        lon: +coords[2],
        name: value,
        cc: "",
        mode: "plane",
      };
      return valid(p) ? [p] : [];
    }
    const cached = recent.get(q);
    if (cached) return cached;
    const exact = direct.get(q);
    const bucket: Place[][] = [exact ?? [], [], [], [], []];
    for (const { name, alt, place, codes } of index) {
      if (codes.includes(q)) continue;
      if (
        name === q ||
        (!place.code && alt.includes(q) && alt.split(",").includes(q))
      )
        bucket[place.code ? 2 : 1].push(place);
      else if (name.startsWith(q) || codes.some((c) => c.startsWith(q)))
        bucket[3].push(place);
      else if (q.length > 2 && (alt.includes(q) || name.includes(q)))
        bucket[4].push(place);
    }
    const result = bucket.flat().slice(0, 20);
    if (recent.size > 1024) recent.clear();
    recent.set(q, result);
    return result;
  }
  return { find, cities };
}
export const split = (text: string) =>
  text
    .split(/[>→;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
export function reverse(stops: Stop[]) {
  return stops
    .map((s, i) => ({
      ...s,
      mode: stops[i + 1]?.mode ?? s.mode,
      track: stops[i + 1]?.track?.slice().reverse(),
    }))
    .reverse();
}
export function reorder(stops: Stop[], from: number, to: number) {
  const result = stops.slice();
  result.splice(clamp(to, 0, stops.length - 1), 0, ...result.splice(from, 1));
  return result.map((s, i) =>
    s.track && stops[stops.indexOf(s) - 1] !== result[i - 1]
      ? { ...s, track: undefined }
      : s,
  );
}
function pairs(a: number[][]): Point[] {
  return a.map(([lon, lat]) => ({ lon, lat }));
}
function track(points: Point[], name: string): Stop[] {
  if (points.length < 2 || !points.every(valid))
    throw Error("The track needs at least two valid coordinates.");
  const stop = { mode: "car", cc: "" };
  return [
    { ...stop, ...points[0], name: name + " start" },
    {
      ...stop,
      ...points.at(-1)!,
      name: name + " finish",
      track: points.slice(1, -1),
    },
  ];
}
export function importTrip(text: string, name: string): Stop[] {
  if (text.trim().startsWith("<")) {
    const doc = new DOMParser().parseFromString(text, "application/xml");
    const coords = (e: Element) => ({
      lat: parseFloat(e.getAttribute("lat") ?? ""),
      lon: parseFloat(e.getAttribute("lon") ?? ""),
    });
    const pts = [...doc.querySelectorAll("trkpt,rtept")].map(coords);
    if (pts.length) return track(pts, name);
    const kml = doc.querySelector("LineString coordinates");
    if (kml)
      return track(
        pairs(
          kml
            .textContent!.trim()
            .split(/\s+/)
            .map((s) => s.split(",").map(Number)),
        ),
        name,
      );
    const wpts = [...doc.querySelectorAll("wpt")].map((e) => ({
      ...coords(e),
      cc: "",
      name: e.querySelector("name")?.textContent || name,
      mode: "plane",
    }));
    if (wpts.length && wpts.every(valid)) return wpts;
    throw Error("No valid GPX or KML route found.");
  }
  const data = JSON.parse(text);
  const features = data.features ?? [data];
  const stops: Stop[] = [];
  for (const f of features) {
    const g = f.geometry ?? f;
    if (g.type === "LineString")
      stops.push(
        ...track(pairs(g.coordinates), String(f.properties?.name || name)),
      );
    else if (g.type === "Point")
      stops.push({
        ...pairs([g.coordinates])[0],
        name: String(f.properties?.name ?? name),
        cc: "",
        mode: "plane",
      });
  }
  if (!stops.length || !stops.every(valid))
    throw Error("Use GeoJSON points or a LineString.");
  return stops;
}
export async function road(a: Stop, b: Stop, s: Sources) {
  const profile =
    b.mode === "walking"
      ? "walking"
      : b.mode === "bicycle"
        ? "cycling"
        : "driving";
  const endpoint = new URL(
    s.routing.replace("{key}", encodeURIComponent(s.key)),
    location.href,
  );
  endpoint.pathname =
    endpoint.pathname.replace(/\/$/, "") +
    "/route/v1/" +
    profile +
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
  const response = await fetch(endpoint, {
    signal: AbortSignal.timeout(12000),
    referrerPolicy: "no-referrer",
  });
  const pts = pairs((await response.json()).routes[0].geometry.coordinates);
  if (!pts.length || !pts.every(valid)) throw Error();
  return pts;
}
