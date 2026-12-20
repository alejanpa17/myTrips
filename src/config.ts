import themes from "./themes.json";
import { defaultTiming, sample, type Stop } from "./timeline";
export { themes };
export const defaults = {
  theme: themes[0],
  miles: false,
  highlight: defaultTiming,
  countries: {} as Record<string, string>,
  borders: true,
  admin: false,
  cities: false,
  nations: false,
  rivers: false,
  lakes: true,
  contrails: true,
  altitude: 1,
  scale: 1,
  paint: "#ff550f",
  pace: 1,
  rotation: 0,
  zoom: 1,
  pitch: 1,
  aspect: "16:9",
  sound: false,
  volume: 0.55,
};
export type Options = typeof defaults;
export const sources = {
  dem: "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png",
  imagery: "",
  routing: "",
  search: "",
  key: "",
  detail: false,
  preview: 720,
  credit: "",
};
export type Sources = typeof sources;
export function project(name = "Atlantic escape", stops: Stop[] = sample) {
  return { id: crypto.randomUUID(), name, stops, options: defaults };
}
export type Project = ReturnType<typeof project>;
