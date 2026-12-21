import { defaultMotion, sample, type Stop } from "./timeline";
import presets from "./themes.json";
export const themes = presets.map((t) => ({
  ...t,
  labelTint: t.style === 4 ? "#fffdf6" : "#08172c",
  labelOpacity: t.style === 4 ? 0.58 : 0.55,
  labelRadius: 24,
  labelPadding: 13,
}));
export const defaults = {
  theme: themes[0],
  miles: false,
  ...defaultMotion,
  reveal: 0.25,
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
  cycling: "",
  walking: "",
  roads: null as boolean | null,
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
