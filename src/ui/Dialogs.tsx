import { Download, CheckCircle2 } from "lucide-react";
import { configure, changeOptions, useStore } from "@/state/store";
import type { ExportFlow } from "@/app/useExportFlow";
import { clock } from "@/app/video";
import type { Film } from "@/story/timeline";
import type { Studio } from "@/render/studio";
import { AntiAliasing } from "./options";
import { Modal } from "./ui";
type CloseProps = { close: () => void };
export function RoadConsent() {
  const settings = useStore((s) => s.settings);
  const decide = (answer: boolean) => configure({ ...settings, roads: answer });
  return (
    <Modal title="Use real roads for ground legs?" close={() => decide(false)}>
      <p>
        Only the start and end coordinates of each leg are sent to the routing
        service.
      </p>
      <p>
        Routes are cached on this device. The default service, FOSSGIS, logs
        requests. You can change this choice and the service in Settings.
      </p>
      <button autoFocus className="primary" onClick={() => decide(true)}>
        Use real roads
      </button>
      <button className="secondary" onClick={() => decide(false)}>
        Use direct paths
      </button>
    </Modal>
  );
}
export function CreditsDialog({ close }: CloseProps) {
  const credit = useStore((s) => s.settings.credit);
  return (
    <Modal title="Map credits" close={close}>
      <p>
        Map data from Natural Earth and OurAirports. Adapted{" "}
        <a href="https://www.solarsystemscope.com/textures/">
          Solar System Scope
        </a>{" "}
        Earth day texture and <a href="https://www.geonames.org/">GeoNames</a>{" "}
        cities under{" "}
        <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
        Relief and ocean depth adapted from NOAA NCEI ETOPO 2022.
      </p>
      <p>
        <a href="./terrain.txt" target="_blank">
          Mapzen terrain source attributions
        </a>{" "}
        ·{" "}
        <a href="./credits.txt" target="_blank">
          Full credits
        </a>
      </p>
      <p>{credit}</p>
      <p>
        <a href="./third-party.txt" target="_blank">
          Software licenses
        </a>
      </p>
    </Modal>
  );
}
export function ExportComplete({ close }: CloseProps) {
  const credit = useStore((s) => s.settings.credit);
  return (
    <Modal title="Export complete" close={close}>
      <CheckCircle2 color="#23a57e" />
      <p>Your MP4 is ready. The download has started.</p>
      <p>
        Include the{" "}
        <a href="./credits.txt" target="_blank">
          map and imagery credits
        </a>{" "}
        when sharing it. {credit}
      </p>
      <button className="primary" onClick={close}>
        Done
      </button>
    </Modal>
  );
}
export function ExportDialog({
  flow,
  close,
  film,
  studio,
  loading,
  msg,
  readyToPlay,
}: CloseProps & {
  flow: ExportFlow;
  film: Film;
  studio?: Studio;
  loading: string;
  msg: string;
  readyToPlay: boolean;
}) {
  const { resolution, size, output, error, progress, download, cancel } = flow;
  const busy = progress !== undefined;
  const name = useStore((s) => s.trip.name);
  const aspect = useStore((s) => s.trip.options.aspect);
  const sound = useStore((s) => s.trip.options.sound);
  const settings = useStore((s) => s.settings);
  const { antialias } = settings;
  const { fps } = film;
  return (
    <Modal title="Export video" close={close} busy={busy}>
      <p>
        {name} · {aspect} · {clock(film.duration)} · H.264 MP4
      </p>
      <div className="grid grid-cols-2 gap-3">
        <label className="field">
          Resolution
          <select
            disabled={busy}
            value={resolution}
            onChange={(e) => size(+e.target.value)}
          >
            {[360, 720, 1080, 2160].map((n) => (
              <option key={n} value={n}>
                {n}p
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Frame rate
          <select
            disabled={busy}
            value={fps}
            onChange={(e) => changeOptions({ fps: +e.target.value })}
          >
            {[24, 30, 60].map((n) => (
              <option key={n} value={n}>
                {n} fps
              </option>
            ))}
          </select>
        </label>
      </div>
      <AntiAliasing
        enabled={antialias}
        disabled={busy}
        onChange={(enabled) => configure({ ...settings, antialias: enabled })}
      />
      <p>
        {output.width} × {output.height} · {sound ? "With music" : "Silent"} ·
        Rendered on this device
      </p>
      {busy ? (
        <>
          <progress
            aria-label="Export progress"
            max="1"
            value={progress.fraction}
          />
          <div className="row">
            <span>
              {progress.fraction === 1
                ? "Finalizing MP4"
                : "Rendering " + Math.floor(progress.fraction * 100) + "%"}
              {progress.remaining !== undefined && (
                <small className="block">
                  About {progress.remaining} s remaining
                </small>
              )}
            </span>
            <button className="secondary" onClick={cancel}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <button className="primary" disabled={!readyToPlay} onClick={download}>
          <Download size={17} />
          {loading || "Download MP4"}
        </button>
      )}
      {!studio && !loading && msg && <p role="alert">{msg}</p>}
      {error && <p role="alert">{error}</p>}
    </Modal>
  );
}
