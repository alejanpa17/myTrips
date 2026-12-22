import { useState } from "react";
import { project, type Project } from "@/state/config";
import { switchTo, change, useStore } from "@/state/store";
export function useProjects(
  seek: (t: number) => void,
  select: (tab: number) => void,
  close: () => void,
) {
  const trip = useStore((s) => s.trip);
  const projects = useStore((s) => s.projects);
  const [title, rename] = useState(trip.name);
  function create() {
    switchTo(project(undefined, []));
    seek(0);
    select(0);
    close();
  }
  function open(t: Project) {
    switchTo(t);
    seek(0);
    close();
  }
  function saveName() {
    change({ name: title });
    close();
  }
  return { trip, projects, title, rename, create, open, saveName };
}
