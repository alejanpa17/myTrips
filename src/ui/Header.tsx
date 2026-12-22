import { useState } from "react";
import {
  Check,
  CloudCheck,
  Undo2,
  Redo2,
  Settings2,
  Sun,
  Moon,
  Monitor,
  Download,
  ChevronDown,
  Plus,
  FolderOpen,
} from "lucide-react";
import { useStore, undo, redo } from "@/state/store";
import { useProjects } from "@/app/useProjects";
import type { OpenPanel } from "@/app/panels";
import { Icon, Modal } from "./ui";
function Appearance() {
  const [mode, setMode] = useState(
    document.documentElement.dataset.appearance ?? "system",
  );
  const Symbol = mode === "dark" ? Moon : mode === "light" ? Sun : Monitor;
  return (
    <label className="appearance" title="Interface theme">
      <Symbol size={17} />
      <span>{mode}</span>
      <ChevronDown size={13} />
      <select
        aria-label="Interface theme"
        value={mode}
        onChange={(event) => {
          const choice = event.target.value;
          setMode(choice);
          window.dispatchEvent(
            new CustomEvent("appearance", { detail: choice }),
          );
        }}
      >
        <option value="light">Light</option>
        <option value="dark">Dark</option>
        <option value="system">System</option>
      </select>
    </label>
  );
}
function History({ project = false }: { project?: boolean }) {
  const canUndo = useStore((s) => !!s.past.length);
  const canRedo = useStore((s) => !!s.future.length);
  return (
    <div className={project ? "projectHistory" : "history flex"}>
      <Icon
        title={project ? "Undo last edit" : "Undo"}
        disabled={!canUndo}
        onClick={undo}
      >
        <Undo2 />
      </Icon>
      <Icon
        title={project ? "Redo last edit" : "Redo"}
        disabled={!canRedo}
        onClick={redo}
      >
        <Redo2 />
      </Icon>
    </div>
  );
}
export function Header({
  readyToPlay,
  modal,
}: {
  readyToPlay: boolean;
  modal: OpenPanel;
}) {
  const name = useStore((s) => s.trip.name);
  const saved = useStore((s) => s.saved);
  return (
    <header>
      <div className="brand">
        <img src="./mark.svg" alt="" />
        Travel Wrapped
      </div>
      <div className="divider" />
      <button className="project" onClick={() => modal("Projects")}>
        <span>{name}</span>
        <ChevronDown size={16} />
      </button>
      <span className="saved">
        <CloudCheck size={16} />
        {saved ? "Saved" : "Saving…"}
      </span>
      <div className="flex-1" />
      <History />
      <div className="divider thin" />
      <Appearance />
      <Icon title="Settings" onClick={() => modal("Settings")}>
        <Settings2 />
      </Icon>
      <button
        className="primary export"
        disabled={!readyToPlay}
        onClick={() => modal("Export video")}
      >
        <Download size={17} />
        Export<span>video</span>
      </button>
    </header>
  );
}
export function Projects({
  close,
  seek,
  select,
}: {
  close: () => void;
  seek: (t: number) => void;
  select: (tab: number) => void;
}) {
  const { trip, projects, title, rename, create, open, saveName } = useProjects(
    seek,
    select,
    close,
  );
  return (
    <Modal title="Projects" close={close}>
      <History project />
      <label className="field">
        Project name
        <input value={title} onChange={(e) => rename(e.target.value)} />
      </label>
      <div className="row">
        <button className="secondary" onClick={create}>
          <Plus size={16} />
          New project
        </button>
        <button className="primary" disabled={!title.trim()} onClick={saveName}>
          Rename
        </button>
      </div>
      <div className="results">
        {(projects.length ? projects : [trip]).map((t) => (
          <button key={t.id} onClick={() => open(t)}>
            <FolderOpen size={18} />
            {t.name}
            {t.id === trip.id && <Check size={15} />}
          </button>
        ))}
      </div>
    </Modal>
  );
}
