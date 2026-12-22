import type { Point, Stop } from "@/story/timeline";

export type Place = Stop & {
  kind: "City" | "Airport" | "Country" | "Coordinates" | "Online";
  description?: string;
  capital?: string;
  iata?: string;
  icao?: string;
  region?: string;
  area?: string;
  population?: number;
};
export function stopOf(p: Place): Stop {
  const { name, cc, lat, lon, code, mode } = p;
  return {
    name: p.capital || name,
    cc,
    lat,
    lon,
    mode,
    ...(code ? { code } : {}),
  };
}
export const region = new Intl.DisplayNames(["en"], { type: "region" });
export function country(cc: string) {
  return /^[A-Z]{2}$/.test(cc) ? (region.of(cc) ?? cc) : "Custom location";
}
export function fold(value: string) {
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
export const split = (text: string) =>
  text
    .replace(/^# Travel Wrapped .*$/gm, "")
    .split(/[>→;\n]+/)
    .map((x) => x.trim())
    .filter(Boolean);
export function reverse(stops: Stop[]) {
  return stops
    .map((s, i) => ({
      ...s,
      mode: stops[i + 1]?.mode ?? s.mode,
      track: stops[i + 1]?.track?.slice().reverse(),
      pathSource: stops[i + 1]?.pathSource,
      vehicle: stops[i + 1]?.vehicle,
    }))
    .reverse();
}
export function reorder(stops: Stop[], from: number, to: number) {
  const result = stops.slice();
  result.splice(
    Math.min(stops.length - 1, Math.max(0, to)),
    0,
    ...result.splice(from, 1),
  );
  return result.map((s, i) =>
    (s.track || s.pathSource) && stops[stops.indexOf(s) - 1] !== result[i - 1]
      ? { ...s, track: undefined, pathSource: undefined }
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
