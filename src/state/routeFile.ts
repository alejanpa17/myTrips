import {
  defaults,
  minLegRange,
  project,
  restoreOptions,
  themes,
  type Options,
  type Project,
} from "./config";
import { valid } from "@/search/places";
import { profile } from "./routing";
import { vehicles } from "@/render/vehicles";
import { type Point, type Stop } from "@/story/timeline";

const format = "Travel Wrapped",
  version = 1;
const namespace = "urn:travel-wrapped:project";
const comment = "# Travel Wrapped ";
export const routeFormats = {
  json: ["JSON · Full project", "application/json"],
  txt: ["Plain text · Bulk route", "text/plain"],
  geojson: ["GeoJSON", "application/geo+json"],
  gpx: ["GPX", "application/gpx+xml"],
  kml: ["KML", "application/vnd.google-earth.kml+xml"],
};
export type RouteFormat = keyof typeof routeFormats;

export function filename(name: string, ext: string) {
  let base = name
    .normalize("NFC")
    .trim()
    .replace(/[^\p{L}\p{M}\p{N}_.-]+/gu, "-")
    .replace(/^[.-]+|[.-]+$/g, "");
  base =
    Array.from(base)
      .slice(0, 90)
      .join("")
      .replace(/[.-]+$/, "") || "Travel-Wrapped";
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(base)) base = "_" + base;
  return base + "." + ext;
}

function check(
  condition: unknown,
  message = "Invalid Travel Wrapped project data.",
): asserts condition {
  if (!condition) throw Error(message);
}
// Project documents carry only fields in the film schema. Browser preferences,
// project ids, service URLs and arbitrary extra properties never enter the file.
function fields<T extends object>(shape: T, data: unknown): T {
  check(data && typeof data === "object" && !Array.isArray(data));
  const result = { ...shape };
  for (const k of Object.keys(shape) as (keyof T)[]) {
    const value = (data as T)[k];
    if (typeof shape[k] === "object") continue;
    check(
      typeof value === typeof shape[k] &&
        (typeof value !== "number" || Number.isFinite(value)),
    );
    if (typeof shape[k] === "string" && String(shape[k]).startsWith("#"))
      check(/^#[\da-f]{6}$/i.test(String(value)));
    result[k] = value;
  }
  return result;
}
function cleanOptions(data: Options) {
  // Version 1 projects created before the title was editable omit this field.
  const o = fields(defaults, {
    ...data,
    overviewTitle: data?.overviewTitle ?? defaults.overviewTitle,
  });
  check(Number.isInteger(data.theme?.style) && themes[data.theme.style]);
  o.theme = fields(themes[data.theme.style], data.theme);
  o.highlight = fields(defaults.highlight, data.highlight);
  check(
    [24, 30, 60].includes(o.fps) &&
      ["16:9", "9:16", "1:1", "4:5"].includes(o.aspect) &&
      ["off", "subtle", "strong"].includes(o.burst),
  );
  check(
    o.pace > 0 &&
      o.minLeg >= minLegRange.min &&
      o.maxLeg >= o.minLeg &&
      o.maxLeg <= 16 &&
      o.intro >= 0 &&
      o.outro >= 0 &&
      o.transition >= 0.1 &&
      o.vehicleFade > 0,
  );
  check(
    o.highlight.fadeIn > 0 && o.highlight.fadeOut > 0 && o.highlight.hold >= 0,
  );
  check(data.countries && typeof data.countries === "object");
  o.countries = Object.fromEntries(
    Object.entries(data.countries).filter(
      ([cc, v]) =>
        /^[A-Z]{2}$/.test(cc) &&
        typeof v === "string" &&
        /^#[a-f0-9]{6}$/i.test(v),
    ),
  );
  return restoreOptions(o);
}
function point(p: Point) {
  check(p && valid(p), "A route coordinate is missing or out of range.");
  return { lat: p.lat, lon: p.lon };
}
function cleanStop(s: Stop): Stop {
  check(
    s &&
      typeof s.name === "string" &&
      typeof s.cc === "string" &&
      /^(?:[A-Z]{2})?$/.test(s.cc),
  );
  check(
    typeof s.mode === "string" && Object.hasOwn(vehicles, s.mode),
    "Unknown transport mode in route.",
  );
  const stop: Stop = { ...point(s), name: s.name, cc: s.cc, mode: s.mode };
  for (const key of ["code", "date"] as const)
    if (s[key] !== undefined) {
      check(typeof s[key] === "string");
      stop[key] = s[key];
    }
  if (s.track !== undefined) {
    check(Array.isArray(s.track));
    stop.track = s.track.map(point);
  }
  if (s.pathSource === "road" || s.pathSource === "direct")
    stop.pathSource = s.pathSource;
  return stop;
}
function appearance(o: Options) {
  return {
    paint: o.paint,
    scale: o.scale,
    contrails: o.contrails,
    altitude: o.altitude,
    vehicleFade: o.vehicleFade,
  };
}
export function projectData(trip: Project, resolved: Stop[] = trip.stops) {
  const options = cleanOptions(trip.options);
  const stops = trip.stops.map((s, i) => {
    const stop = cleanStop(s);
    if (!i) return stop;
    if (s.track === undefined && profile(s.mode)) {
      const track = resolved[i].track;
      if (track) stop.track = track.map(point);
      stop.pathSource = track ? "road" : "direct";
    }
    const vehicle = appearance(options);
    return { ...stop, vehicle: fields(vehicle, { ...vehicle, ...s.vehicle }) };
  });
  return { format, version, name: trip.name, stops, options };
}
type DocumentData = ReturnType<typeof projectData>;
function unpack(data: DocumentData) {
  check(
    data.version === version,
    `Unsupported Travel Wrapped file version ${String(data.version)}. Expected version ${version}.`,
  );
  check(
    data.format === format &&
      typeof data.name === "string" &&
      data.name.trim() &&
      Array.isArray(data.stops),
  );
  const options = cleanOptions(data.options);
  const global = appearance(options);
  const stops = data.stops.map((raw, i) => {
    const stop = cleanStop(raw);
    if (i) {
      const vehicle = fields(global, raw.vehicle);
      check(
        vehicle.scale > 0 && vehicle.vehicleFade > 0 && vehicle.altitude >= 0,
      );
      const overrides = Object.entries(vehicle).filter(
        ([k, v]) => global[k as keyof typeof global] !== v,
      );
      if (overrides.length) stop.vehicle = Object.fromEntries(overrides);
    }
    return stop;
  });
  return { ...project(data.name, stops), options };
}

const bulk = (stops: Stop[]) =>
  stops
    .map(
      (s) =>
        s.code || (!/[>→;\r\n]/.test(s.name) && s.name) || s.lat + ", " + s.lon,
    )
    .join(" > ");
const xml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function exportRoute(
  trip: Project,
  ext: RouteFormat,
  resolved = trip.stops,
  withSettings = true,
) {
  const data = projectData(trip, resolved);
  const json = JSON.stringify(data);
  const points = data.stops.flatMap((s) => [...(s.track ?? []), s]);
  const coords = points.map((p) => [p.lon, p.lat]);
  const meta =
    '<tw:project xmlns:tw="' + namespace + '">' + xml(json) + "</tw:project>";
  let text: string;
  switch (ext) {
    case "json":
      text = JSON.stringify(data, null, 2);
      break;
    case "txt":
      text = bulk(data.stops) + (withSettings ? "\n" + comment + json : "");
      break;
    case "geojson":
      text = JSON.stringify({
        type: "FeatureCollection",
        travelWrapped: data,
        features: [
          ...data.stops.map((s) => ({
            type: "Feature",
            properties: {
              name: s.name,
              mode: s.mode,
              code: s.code,
              date: s.date,
              cc: s.cc,
            },
            geometry: { type: "Point", coordinates: [s.lon, s.lat] },
          })),
          ...(coords.length > 1
            ? [
                {
                  type: "Feature",
                  properties: { name: data.name },
                  geometry: { type: "LineString", coordinates: coords },
                },
              ]
            : []),
        ],
      });
      break;
    case "gpx":
      text =
        '<?xml version="1.0" encoding="UTF-8"?><gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="Travel Wrapped"><metadata><name>' +
        xml(data.name) +
        "</name><extensions>" +
        meta +
        "</extensions></metadata><rte>" +
        points
          .map(
            (p) =>
              '<rtept lat="' +
              p.lat +
              '" lon="' +
              p.lon +
              '">' +
              ("name" in p ? "<name>" + xml(String(p.name)) + "</name>" : "") +
              "</rtept>",
          )
          .join("") +
        "</rte></gpx>";
      break;
    case "kml":
      text =
        '<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>' +
        xml(data.name) +
        "</name><ExtendedData>" +
        meta +
        "</ExtendedData>" +
        data.stops
          .map(
            (s) =>
              "<Placemark><name>" +
              xml(s.name) +
              "</name><Point><coordinates>" +
              s.lon +
              "," +
              s.lat +
              "</coordinates></Point></Placemark>",
          )
          .join("") +
        (coords.length > 1
          ? "<Placemark><LineString><coordinates>" +
            coords.map((c) => c.join(",")).join(" ") +
            "</coordinates></LineString></Placemark>"
          : "") +
        "</Document></kml>";
      break;
  }
  return { name: filename(data.name, ext), type: routeFormats[ext][1], text };
}

// Unmarked third-party files continue through the existing track / bulk importer.
export function readProject(text: string): Project | undefined {
  const source = text.trim();
  const [firstLine, settingsLine] = source.split(/\r?\n/);
  if (settingsLine?.startsWith(comment)) {
    const trip = unpack(JSON.parse(settingsLine.slice(comment.length)));
    check(
      bulk(trip.stops) === firstLine,
      "The bulk route was edited. Paste its first line to create a revised route.",
    );
    return trip;
  }
  if (source.startsWith("{")) {
    const data = JSON.parse(source);
    if (!data || typeof data !== "object")
      throw Error("Invalid route document.");
    if ("travelWrapped" in data) return unpack(data.travelWrapped);
    if (
      data.format === format ||
      "stops" in data ||
      ("version" in data && !("type" in data))
    )
      return unpack(data);
  } else if (source.startsWith("<")) {
    const doc = new DOMParser().parseFromString(source, "application/xml");
    check(!doc.querySelector("parsererror"), "Invalid GPX or KML file.");
    const node = doc.getElementsByTagNameNS(namespace, "project")[0];
    if (node) return unpack(JSON.parse(node.textContent ?? ""));
  }
}
