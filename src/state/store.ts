import { create } from "zustand";
import { get, set } from "idb-keyval";
import {
  restoreOptions,
  project,
  sources,
  type Project,
  type Sources,
} from "./config";
import { sample, type Stop } from "@/story/timeline";
const demo: Stop[] = [
  ...sample,
  {
    name: "Paris",
    cc: "FR",
    lat: 49.0097,
    lon: 2.5479,
    code: "CDG",
    mode: "plane",
  },
  { name: "Rome", cc: "IT", lat: 41.8, lon: 12.24, code: "FCO", mode: "plane" },
];
// Playback is transient. Only project edits enter undo history and autosave.
type Playback = {
  time: number;
  playing: boolean;
  rate: number;
  orbit?: { lat: number; lon: number; distance: number };
};
type State = Playback & {
  trip: Project;
  projects: Project[];
  past: Project[];
  future: Project[];
  settings: Sources;
  ready: boolean;
  saved: boolean;
  warning: string;
};
export const useStore = create<State>(() => ({
  time: 1.7,
  playing: false,
  rate: 1,
  trip: project(undefined, demo),
  projects: [],
  past: [],
  future: [],
  settings: sources,
  ready: false,
  saved: false,
  warning: "",
}));
const state = useStore.getState,
  put = useStore.setState;
export async function restore() {
  try {
    const [projects, settings] = await Promise.all([
      get<Project[]>("trips"),
      Promise.resolve(JSON.parse(localStorage.getItem("settings") ?? "{}")),
    ]);
    for (const entry of projects ?? [])
      entry.options = restoreOptions(entry.options);
    put({
      trip: projects?.[0] ?? state().trip,
      projects: projects ?? [],
      settings: { ...sources, ...settings },
      saved: true,
    });
  } catch {
    put({ warning: "Local storage is unavailable. Changes may not persist." });
  }
  if (!state().projects.length) save(state().trip, [], []);
  put({ ready: true });
}
export function configure(settings: Sources) {
  put({ settings });
  try {
    localStorage.setItem("settings", JSON.stringify(settings));
  } catch {
    put({ warning: "Settings could not be saved." });
  }
}
function save(trip: Project, past: Project[], future: Project[]) {
  const projects = [trip, ...state().projects.filter((t) => t.id !== trip.id)];
  put({ trip, projects, past, future, saved: false });
  void set("trips", projects)
    .then(() => {
      if (state().trip === trip) put({ saved: true });
    })
    .catch(() => put({ warning: "Autosave failed. Check browser storage." }));
}
export function switchTo(trip: Project) {
  save(trip, [], []);
}
export function change(update: Partial<Project>) {
  const { trip, past } = state();
  save({ ...trip, ...update }, [...past, trip], []);
}
export function changeOptions(patch: Partial<Project["options"]>) {
  change({ options: { ...state().trip.options, ...patch } });
}
export function setPlayback(update: Partial<Playback>) {
  put(update);
}
export function undo() {
  const { trip, past, future } = state();
  if (past.length) save(past.at(-1)!, past.slice(0, -1), [...future, trip]);
}
export function redo() {
  const { trip, past, future } = state();
  if (future.length) save(future.at(-1)!, [...past, trip], future.slice(0, -1));
}
