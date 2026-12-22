import { useRef, useEffect, useLayoutEffect, type RefObject } from "react";
import {
  ChevronDown,
  RectangleHorizontal,
  Minimize2,
  Maximize2,
  LoaderCircle,
  Info,
} from "lucide-react";
import { perf } from "@/perf/perf";
import type { DB } from "@/search/directory";
import type { Studio } from "@/render/studio";
import type { OpenPanel } from "@/app/panels";
import { clamp, type Film } from "@/story/timeline";
import { useStore, change, changeOptions, setPlayback } from "@/state/store";
import { videoSize } from "@/app/video";
import { Player } from "./Player";
import { Icon } from "./ui";
export function PreviewToolbar({
  expanded,
  expand,
}: {
  expanded: boolean;
  expand: (value: boolean) => void;
}) {
  const theme = useStore((s) => s.trip.options.theme);
  const aspect = useStore((s) => s.trip.options.aspect);
  return (
    <div className="toolbar row">
      <div className="flex items-center gap-3">
        <h2>Preview</h2>
        <span className="themeName">
          <span style={{ background: theme.ocean }} />
          {theme.name}
        </span>
      </div>
      <div className="flex items-center gap-2">
        <label className="format">
          <RectangleHorizontal size={17} />
          {aspect}
          <ChevronDown size={14} />
          <select
            aria-label="Aspect ratio"
            value={aspect}
            onChange={(e) => changeOptions({ aspect: e.target.value })}
          >
            {["16:9", "9:16", "1:1", "4:5"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <Icon
          title={expanded ? "Exit expanded view" : "Expand preview"}
          onClick={() => expand(!expanded)}
        >
          {expanded ? <Minimize2 /> : <Maximize2 />}
        </Icon>
      </div>
    </div>
  );
}
export function MapCredits({
  routed,
  modal,
}: {
  routed: boolean;
  modal: OpenPanel;
}) {
  return (
    <>
      {routed && (
        <div className="routeCredits">
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
          >
            © OpenStreetMap contributors
          </a>{" "}
          · OSRM ·{" "}
          <a
            href="https://www.openstreetmap.org/fixthemap"
            target="_blank"
            rel="noreferrer"
          >
            Fix the map
          </a>
        </div>
      )}
      <button className="credits" onClick={() => modal("Map credits")}>
        <Info size={12} />
        Natural Earth · NOAA · Solar System Scope · GeoNames · Mapzen
      </button>
    </>
  );
}
type PreviewProps = {
  studio?: Studio;
  film: Film;
  canvas: RefObject<HTMLCanvasElement | null>;
  loading: string;
  busy: boolean;
  db?: DB;
  msg: string;
  fallback: boolean;
  readyToPlay: boolean;
  seek: (n: number) => void;
  toggle: () => void;
};
export function Preview({
  studio,
  film,
  canvas,
  loading,
  busy,
  db,
  msg,
  fallback,
  readyToPlay,
  seek,
  toggle,
}: PreviewProps) {
  perf?.beforeReact();
  useLayoutEffect(() => {
    perf?.commit();
  });
  const time = useStore((s) => s.time);
  const orbit = useStore((s) => s.orbit);
  const o = useStore((s) => s.trip.options);
  const stops = useStore((s) => s.trip.stops);
  const warning = useStore((s) => s.warning);
  const antialias = useStore((s) => s.settings.antialias);
  const short = useStore((s) => s.settings.preview);
  const preview = videoSize(o.aspect, short);
  const position = film.position(time);
  const { renderTime } = position;
  const explore = (next: typeof orbit) => setPlayback({ orbit: next });
  const drag = useRef<
    { x: number; y: number; lat: number; lon: number } | undefined
  >(undefined);
  useEffect(() => {
    if (!studio || loading || busy) return;
    studio.resize(preview.width, preview.height);
    studio.draw(film, renderTime, o, db?.cities, orbit);
  }, [
    studio,
    loading,
    busy,
    preview.width,
    preview.height,
    film,
    renderTime,
    o,
    db,
    orbit,
  ]);
  return (
    <>
      <div className="stage">
        <div
          className={"screen " + (orbit ? "picking" : "")}
          style={{
            aspectRatio: preview.width / preview.height,
            width:
              "min(100%, " + (100 * preview.width) / preview.height + "cqh)",
          }}
        >
          <canvas
            key={antialias ? "quality" : "fast"}
            style={{ visibility: busy ? "hidden" : "visible" }}
            ref={canvas}
            aria-label="Animated travel globe"
            onPointerDown={(e) => {
              if (!orbit) return;
              drag.current = { ...orbit, x: e.clientX, y: e.clientY };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !orbit) return;
              explore({
                ...orbit,
                lat: clamp(
                  d.lat + (e.clientY - d.y) * orbit.distance * 0.09,
                  -89.99,
                  89.99,
                ),
                lon: d.lon - (e.clientX - d.x) * orbit.distance * 0.09,
              });
            }}
            onWheel={(e) => {
              if (orbit)
                explore({
                  ...orbit,
                  distance: clamp(
                    orbit.distance * Math.exp(e.deltaY * 0.002),
                    0.008,
                    4,
                  ),
                });
            }}
            onPointerUp={(e) => {
              const d = drag.current;
              drag.current = undefined;
              if (
                !orbit ||
                !d ||
                Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4
              )
                return;
              const rect = e.currentTarget.getBoundingClientRect();
              const p = studio?.pick(
                (e.clientX - rect.left) / rect.width,
                (e.clientY - rect.top) / rect.height,
              );
              if (p) {
                change({
                  stops: [
                    ...stops,
                    {
                      ...p,
                      cc: studio?.locate(p) ?? "",
                      name: "Stop " + (stops.length + 1),
                      mode: "plane",
                    },
                  ],
                });
                setPlayback({ orbit: undefined, time: film.duration });
              }
            }}
          />
          {loading && (
            <div className="load">
              <LoaderCircle className="animate-spin" />
              {loading}
            </div>
          )}
          {orbit && (
            <div className="hint">
              Drag to rotate · Tap to add
              <button
                onClick={() =>
                  explore({ ...orbit, distance: orbit.distance * 0.65 })
                }
              >
                +
              </button>
              <button
                onClick={() =>
                  explore({
                    ...orbit,
                    distance: Math.min(4, orbit.distance * 1.5),
                  })
                }
              >
                −
              </button>
              <button onClick={() => explore(undefined)}>Cancel</button>
            </div>
          )}
        </div>
      </div>
      {(msg || warning || fallback) && (
        <div className="warning" role="status">
          {msg ||
            warning ||
            "No detailed route. Marked legs follow direct terrain paths. Check routing in Settings or import GPX."}
        </div>
      )}
      <Player
        film={film}
        position={position}
        readyToPlay={readyToPlay}
        seek={seek}
        toggle={toggle}
      />
    </>
  );
}
