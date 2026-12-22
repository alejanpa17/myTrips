import { useState } from "react";
import { createRoot } from "react-dom/client";
import { useStore, setPlayback } from "@/state/store";
import { Header, Projects } from "@/ui/Header";
import { Sidebar } from "@/ui/Sidebar";
import { Preview, PreviewToolbar, MapCredits } from "@/ui/Preview";
import {
  RoadConsent,
  CreditsDialog,
  ExportDialog,
  ExportComplete,
} from "@/ui/Dialogs";
import { Settings } from "@/ui/options";
import { useDirectory } from "./useDirectory";
import { useStudio } from "./useStudio";
import { usePlayback } from "./usePlayback";
import { useExportFlow } from "./useExportFlow";
import { useKeyboardShortcuts } from "./useKeyboardShortcuts";
import type { Panel } from "./panels";
import "@fontsource-variable/manrope";
import "@/ui/style.css";

function App() {
  const [tab, select] = useState(0);
  const [panel, set] = useState<Panel>("");
  const [expanded, expand] = useState(false);
  const [msg, notice] = useState("");
  const db = useDirectory(notice);
  const { film, studio, canvas, loading, routed, fallback, consent } =
    useStudio(notice);
  const flow = useExportFlow({ studio, film, db, routed, panel, set });
  const { busy } = flow;
  const { seek, pick, toggle } = usePlayback(film, loading, busy);
  useKeyboardShortcuts(panel, busy, toggle, expand);
  const needsDirectory = useStore(
    (s) => s.trip.options.cities || s.trip.options.theme.lights,
  );
  const readyToPlay =
    !!studio &&
    !!film.duration &&
    !loading &&
    !busy &&
    (!needsDirectory || !!db);
  function modal(key: Panel) {
    setPlayback({ playing: false });
    set(key);
    flow.clearError();
  }
  const close = () => modal("");
  return (
    <div className={"app " + (expanded ? "expanded" : "")}>
      <Header readyToPlay={readyToPlay} modal={modal} />
      <Sidebar
        tab={tab}
        select={select}
        loading={loading}
        studio={studio}
        film={film}
        db={db}
        seek={seek}
        notice={notice}
        pick={pick}
      />
      <main>
        <PreviewToolbar expanded={expanded} expand={expand} />
        <Preview
          studio={studio}
          film={film}
          canvas={canvas}
          loading={loading}
          busy={busy}
          db={db}
          msg={msg}
          fallback={fallback}
          readyToPlay={readyToPlay}
          seek={seek}
          toggle={toggle}
        />
        <MapCredits routed={routed} modal={modal} />
      </main>
      {consent && <RoadConsent />}
      {panel === "Settings" && <Settings close={close} />}
      {panel === "Map credits" && <CreditsDialog close={close} />}
      {panel === "Projects" && (
        <Projects close={close} seek={seek} select={select} />
      )}
      {panel === "Export video" && (
        <ExportDialog
          flow={flow}
          close={close}
          film={film}
          studio={studio}
          loading={loading}
          msg={msg}
          readyToPlay={readyToPlay}
        />
      )}
      {panel === "Export complete" && <ExportComplete close={close} />}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
