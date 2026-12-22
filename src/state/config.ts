import { clamp, defaultMotion, sample, type Stop } from "@/story/timeline";
import presets from "@/data/themes.json";
export const themes = presets.map((t) => ({
  ...t,
  labelTint: t.style === 4 ? "#fffdf6" : "#08172c",
  labelOpacity: 0.55,
  labelRadius: 24,
  labelPadding: 13,
}));
export const projectName = "Travel Wrapped";
export const defaults = {
  theme: themes[0],
  miles: false,
  ...defaultMotion,
  overviewTitle: projectName,
  reveal: 0.25,
  countries: {} as Record<string, string>,
  borders: true,
  admin: false,
  cities: false,
  nations: false,
  rivers: false,
  lakes: true,
  contrails: false,
  altitude: 1,
  scale: 0.7,
  paint: "#ffffff",
  rotation: 0,
  zoom: 0.2,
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
  antialias: true,
  credit: "",
};
export type Sources = typeof sources;
export const zoomRange = { min: 0.1, max: 2.2 };
export const minLegRange = { min: 0.1, max: 7 };
export function project(name = projectName, stops: Stop[] = sample) {
  return { id: crypto.randomUUID(), name, stops, options: defaults };
}
export type Project = ReturnType<typeof project>;
export function restoreOptions(saved: Partial<Options>): Options {
  const theme = saved.theme;
  const options = {
    ...defaults,
    ...saved,
    theme: { ...themes[theme?.style ?? 0], ...theme },
    highlight: { ...defaults.highlight, ...saved.highlight },
  };
  options.zoom = clamp(options.zoom, zoomRange.min, zoomRange.max);
  options.vehicleFade = clamp(options.vehicleFade, 0.1, 1);
  options.pace = clamp(options.pace, 0.4, 16);
  options.minLeg = clamp(options.minLeg, minLegRange.min, minLegRange.max);
  options.maxLeg = clamp(options.maxLeg, options.minLeg, 16);
  options.transition = clamp(options.transition, 0.1, 1.5);
  options.intro = clamp(options.intro, 0, 3);
  options.outro = clamp(options.outro, 0, 10);
  return options;
}
