import { create } from "zustand";
import { get, set } from "idb-keyval";
import {
  defaults,
  themes,
  project,
  sources,
  type Project,
  type Sources,
} from "./config";
import { sample, type Stop } from "./timeline";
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
type State = {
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
  trip: project("European Summer", demo),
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
    for (const entry of projects ?? []) {
      const o = entry.options;
      const legacy = o.minLeg === undefined;
      entry.options = {
        ...defaults,
        ...o,
        theme: { ...themes[o.theme.style], ...o.theme },
        // Upgrade the old default and retain explicit speed choices.
        pace: legacy && o.pace === 1 ? defaults.pace : o.pace,
        transition:
          legacy && (o.transition === undefined || o.transition === 0.6)
            ? defaults.transition
            : o.transition,
      };
    }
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
export function undo() {
  const { trip, past, future } = state();
  if (past.length) save(past.at(-1)!, past.slice(0, -1), [...future, trip]);
}
export function redo() {
  const { trip, past, future } = state();
  if (future.length) save(future.at(-1)!, [...past, trip], future.slice(0, -1));
}
