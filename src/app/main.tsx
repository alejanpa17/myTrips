import { perf } from "@/perf/perf";
import {
  useLayoutEffect,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { createRoot } from "react-dom/client";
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
  Route,
  Palette,
  SlidersHorizontal,
  Play,
  SkipBack,
  SkipForward,
  Pause,
  Maximize2,
  Minimize2,
  Globe2,
  Music2,
  VolumeX,
  Plus,
  FolderOpen,
  RectangleHorizontal,
  LoaderCircle,
  Info,
  CheckCircle2,
} from "lucide-react";
import { createStudio, type Studio } from "@/render/studio";
import { formatUnits, timeline, clamp, geo } from "@/story/timeline";
import { useRoads } from "@/state/useRoads";
import {
  configure,
  useStore,
  change,
  undo,
  redo,
  switchTo,
  restore,
} from "@/state/store";
import { project } from "@/state/config";
import { filename } from "@/state/routeFile";
import { type DB, openDirectory } from "@/search/directory";
import { RoutePanel, Modal, Icon } from "@/ui/ui";
import { AntiAliasing, Look, Settings } from "@/ui/options";
import { vehicles } from "@/render/vehicles";
import { score } from "@/export/audio";
import "@fontsource-variable/manrope";
import "@/ui/style.css";

const clock = (t: number) => {
  const ms = Math.round(t * 1000);
  return (
    [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
      .map((n) => String(n).padStart(2, "0"))
      .join(":") +
    "." +
    String(ms % 1000).padStart(3, "0")
  );
};
const videoSize = (aspect: string, short: number) => {
  const [x, y] = aspect.split(":").map(Number);
  const even = (n: number) => Math.round(n / 2) * 2;
  return {
    width: even((short * x) / Math.min(x, y)),
    height: even((short * y) / Math.min(x, y)),
  };
};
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
function CommitProbe() {
  useLayoutEffect(() => {
    perf?.commit();
  });
  return null;
}
function App() {
  perf?.beforeReact();
  const { trip, projects, past, future, ready, saved, settings, warning } =
    useStore();
  const { name, options: o, stops } = trip;
  const [db, directory] = useState<DB>(),
    [instance, setStudio] = useState<Studio>();
  const { antialias } = settings;
  const studio = instance?.antialias === antialias ? instance : undefined;
  const roads = useRoads(stops, settings, ready);
  const {
    pace,
    highlight,
    transition,
    minLeg,
    maxLeg,
    intro,
    outro,
    burst,
    vehicleFade,
    fps,
  } = o;
  const film = useMemo(
    () =>
      timeline(
        roads.resolved,
        {
          pace,
          highlight,
          transition,
          minLeg,
          maxLeg,
          intro,
          outro,
          burst,
          vehicleFade,
          fps,
        },
        studio?.locate,
      ),
    [
      roads.resolved,
      pace,
      highlight,
      transition,
      minLeg,
      maxLeg,
      intro,
      outro,
      burst,
      vehicleFade,
      fps,
      studio,
    ],
  );
  const [prepared, setPrepared] = useState<typeof film>();
  const [tab, select] = useState(0),
    [panel, set] = useState(""),
    [title, rename] = useState("");
  const [time, tick] = useState(1.7),
    [playing, play] = useState(false),
    [rate, speed] = useState(1);
  const [orbit, explore] = useState<{
    lat: number;
    lon: number;
    distance: number;
  }>();
  const [expanded, expand] = useState(false),
    [msg, notice] = useState(""),
    [error, fail] = useState("");
  const [preparing, load] = useState("Loading Earth"),
    [progress, report] = useState<{ fraction: number; remaining?: number }>();
  const [resolution, size] = useState(1080);
  const canvas = useRef<HTMLCanvasElement>(null),
    abort = useRef<AbortController>(null);
  const drag = useRef<
    { x: number; y: number; lat: number; lon: number } | undefined
  >(undefined);
  const { time: now, renderTime, segment: active } = film.position(time),
    busy = progress !== undefined;
  const preview = videoSize(o.aspect, settings.preview),
    output = videoSize(o.aspect, resolution);
  // The first hardware capability check can take a second. Share it with
  // Download only while the dialog and its output settings stay the same.
  const prepareVideo = useMemo(() => {
    if (panel !== "Export video") return;
    const { width, height } = videoSize(o.aspect, resolution);
    async function prepare() {
      const { checkVideo, encode } = await import("@/export/export");
      const config = await checkVideo({
        width,
        height,
        fps,
        bitrate: Math.round(width * height * fps * 0.24),
      });
      return { encode, config };
    }
    let pending: ReturnType<typeof prepare> | undefined;
    return () => (pending ??= prepare());
  }, [o.aspect, resolution, fps, panel]);
  useEffect(() => {
    void prepareVideo?.().catch(() => {});
  }, [prepareVideo]);
  const loading =
    roads.loading ||
    preparing ||
    (studio && prepared !== film ? "Preparing route" : "");
  const fallback = film.legs.some((l) => !l.air && l.b.track === undefined);
  const routed = film.legs.some(
    (l, i) =>
      !l.air &&
      l.b.track !== undefined &&
      (stops[i + 1].track === undefined || l.b.pathSource === "road"),
  );
  const decide = (answer: boolean) => configure({ ...settings, roads: answer });
  const seek = useCallback(
    (n: number) => {
      play(false);
      explore(undefined);
      tick(film.position(n, true).time);
    },
    [film],
  );
  const playhead = useRef(now);
  useEffect(() => {
    playhead.current = now;
  }, [now]);
  const pick = useCallback(() => {
    play(false);
    explore({ ...geo(film.frame(playhead.current).normal), distance: 1.75 });
  }, [film]);
  function modal(key: string) {
    play(false);
    set(key);
    fail("");
    rename(name);
  }
  const close = () => modal("");
  function toggle() {
    if (loading || busy || !film.duration) return;
    explore(undefined);
    if (now >= film.duration) tick(0);
    play(!playing);
  }
  useEffect(() => {
    void restore();
    let close: (() => void) | undefined;
    let cancelled = false;
    void offline.then((cacheName) => {
      if (!cancelled)
        close = openDirectory(
          directory,
          () =>
            notice("Local directory unavailable. Reload to restore search."),
          cacheName,
        );
    });
    return () => {
      cancelled = true;
      close?.();
    };
  }, []);
  // WebGL context attributes are fixed at creation. The keyed canvas and
  // its renderer change together, leaving the editor and playhead intact.
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setStudio(undefined);
    load("Loading Earth");
    createStudio(canvas.current!, antialias, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setStudio(next);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        load("");
        notice("Could not initialize WebGL2. " + e);
      });
    return () => controller.abort();
  }, [ready, antialias]);
  useEffect(() => {
    if (!studio || !ready || roads.loading) return;
    const controller = new AbortController();
    load("Preparing route");
    studio
      .prepare(film, settings, controller.signal, (n) =>
        load("Terrain " + Math.round(n * 100) + "%"),
      )
      .then((errors) => {
        if (controller.signal.aborted) return;
        setPrepared(film);
        notice(errors.join(" "));
        load("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setPrepared(film);
          load("");
          notice(String(e));
        }
      });
    return () => controller.abort();
  }, [studio, film, settings, ready, roads.loading]);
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
  useEffect(() => {
    if (!playing || loading) return;
    let id = 0;
    // Sample the playhead once. Depending on each tick would restart audio and animation.
    const start = performance.now(),
      from = playhead.current;
    function animate(t: number) {
      perf?.tick();
      const elapsed = (Math.max(0, t - start) / 1000) * rate + from;
      tick(Math.min(film.duration, elapsed));
      if (elapsed >= film.duration) play(false);
      else id = requestAnimationFrame(animate);
    }
    id = requestAnimationFrame(animate);
    let audio: AudioContext | undefined;
    if (o.sound) {
      audio = new AudioContext();
      const source = audio.createBufferSource();
      const scoreStart = perf?.clock();
      source.buffer = score(film.duration, o.volume);
      if (perf && scoreStart !== undefined) {
        if (perf.scores.length >= 120) perf.scores.shift();
        perf.scores.push(performance.now() - scoreStart);
      }
      source.playbackRate.value = rate;
      source.connect(audio.destination);
      source.start(0, from);
    }
    return () => {
      cancelAnimationFrame(id);
      void audio?.close();
    };
  }, [playing, loading, film, rate, o.sound, o.volume]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        panel ||
        busy ||
        document.querySelector("dialog[open]") ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(
          (e.target as HTMLElement).tagName,
        )
      )
        return;
      if (e.key === "Escape") {
        expand(false);
        explore(undefined);
      }
      if (e.code === "Space") {
        e.preventDefault();
        toggle();
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  async function download() {
    if (!studio || busy || !prepareVideo) return;
    fail("");
    report({ fraction: 0 });
    const controller = new AbortController();
    abort.current = controller;
    try {
      await document.fonts.ready;
      const { encode, config } = await prepareVideo();
      controller.signal.throwIfAborted();
      const source = studio.exportCanvas(output.width, output.height);
      let firstFrame: number | undefined;
      const blob = await encode(
        source,
        config,
        [
          settings.credit,
          routed
            ? "Routing via OSRM. © OpenStreetMap contributors, ODbL. https://www.openstreetmap.org/copyright"
            : "",
        ]
          .filter(Boolean)
          .join(" "),
        film.frameCount,
        (t) => studio.draw(film, t, o, db?.cities),
        (fraction) => {
          // Exclude initial shader compilation and GPU uploads from the estimate.
          const now = performance.now();
          firstFrame ??= now;
          const rendered = Math.round(fraction * film.frameCount);
          const left = film.frameCount - rendered;
          const remaining =
            rendered > 1 && left > 0
              ? Math.max(
                  1,
                  Math.ceil(
                    ((now - firstFrame) * left) / (1000 * (rendered - 1)),
                  ),
                )
              : undefined;
          report({ fraction, remaining });
        },
        controller.signal,
        o.sound ? score(film.duration, o.volume) : undefined,
      );
      const a = document.createElement("a");
      a.download = filename(name, "mp4");
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      set("Export complete");
    } catch (e) {
      if (!controller.signal.aborted) fail(String(e));
    } finally {
      report(undefined);
    }
  }
  const percent = film.duration ? (100 * now) / film.duration : 0;
  const readyToPlay =
    !!studio &&
    !!film.duration &&
    !loading &&
    !busy &&
    (!(o.cities || o.theme.lights) || !!db);
  return (
    <div className={"app " + (expanded ? "expanded" : "")}>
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
        <div className="history flex">
          <Icon title="Undo" disabled={!past.length} onClick={undo}>
            <Undo2 />
          </Icon>
          <Icon title="Redo" disabled={!future.length} onClick={redo}>
            <Redo2 />
          </Icon>
        </div>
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
      <aside>
        <nav>
          {[Route, Palette, SlidersHorizontal].map((I, i) => (
            <button
              key={i}
              onClick={() => select(i)}
              className={tab === i ? "active" : ""}
            >
              <I size={17} />
              {["Route", "Style", "Motion"][i]}
            </button>
          ))}
        </nav>
        <div className="scroll" key={tab}>
          {tab === 0 ? (
            <RoutePanel
              canExport={!loading && !!studio}
              locate={studio?.locate}
              film={film}
              db={db}
              seek={seek}
              notice={notice}
              pick={pick}
            />
          ) : (
            <Look studio={studio} motion={tab === 2} />
          )}
        </div>
        <footer>
          <div>
            <Route />{" "}
            <strong>{formatUnits(film.total(o.miles), o.miles)}</strong>
          </div>
          <i />
          <div>
            <Globe2 />
            <strong>{film.countries.length} countries</strong>
          </div>
        </footer>
      </aside>
      <main>
        <div className="toolbar row">
          <div className="flex items-center gap-3">
            <h2>Preview</h2>
            <span className="themeName">
              <span style={{ background: o.theme.ocean }} />
              {o.theme.name}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label className="format">
              <RectangleHorizontal size={17} />
              {o.aspect}
              <ChevronDown size={14} />
              <select
                aria-label="Aspect ratio"
                value={o.aspect}
                onChange={(e) =>
                  change({ options: { ...o, aspect: e.target.value } })
                }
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
                  explore(undefined);
                  tick(film.duration);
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
        <div className="player">
          <div className="controls row">
            <div className="timer">
              {clock(now)} <span>/</span> <span>{clock(film.duration)}</span>
            </div>
            {active && (
              <span className="currentPhase">
                {active.kind === "travel"
                  ? "Leg " + (active.legIndex + 1)
                  : active.kind === "intro"
                    ? "Intro"
                    : active.kind === "overview"
                      ? "Overview"
                      : "Change"}
              </span>
            )}
            <div className="transport">
              <Icon
                title="Previous leg"
                disabled={!readyToPlay}
                onClick={() => {
                  const target = film.segments.findLast(
                    (s) => s.kind === "travel" && s.first / fps < now - 0.15,
                  );
                  seek(target ? target.first / fps : 0);
                }}
              >
                <SkipBack />
              </Icon>
              <button
                className="play"
                aria-label={playing ? "Pause" : "Play"}
                disabled={!readyToPlay}
                onClick={toggle}
              >
                {playing ? <Pause /> : <Play />}
              </button>
              <Icon
                title="Next leg"
                disabled={!readyToPlay}
                onClick={() =>
                  seek(
                    (film.segments.find(
                      (s) => s.kind === "travel" && s.first / fps > now,
                    ) ?? film.segments.at(-1))!.first / fps,
                  )
                }
              >
                <SkipForward />
              </Icon>
            </div>
            <div className="flex gap-2 items-center">
              <button
                className="rate"
                title="Playback speed"
                onClick={() =>
                  speed(
                    rate === 1 ? 1.5 : rate === 1.5 ? 2 : rate === 2 ? 0.5 : 1,
                  )
                }
              >
                {rate}×
              </button>
              <Icon
                title={o.sound ? "Mute music" : "Enable music"}
                onClick={() => change({ options: { ...o, sound: !o.sound } })}
              >
                {o.sound ? <Music2 /> : <VolumeX />}
              </Icon>
            </div>
          </div>
          <div className="scrubber">
            <div className="track">
              <div style={{ width: percent + "%" }} />
              {film.segments.length <= 80 &&
                film.segments
                  .slice(1)
                  .map((s) => (
                    <i
                      key={s.first}
                      style={{ left: (100 * s.first) / film.frameCount + "%" }}
                    />
                  ))}
            </div>
            <div className="chapters" role="group" aria-label="Video chapters">
              {film.segments.map((s) => {
                const { a, b } = film.legs[s.legIndex];
                const Symbol = vehicles[b.mode].icon;
                const label =
                  s.kind === "travel"
                    ? a.name + " → " + b.name
                    : s.kind === "intro"
                      ? "Intro"
                      : s.kind === "transition"
                        ? "Transition at " + a.name
                        : "Overview";
                return (
                  <button
                    key={s.first}
                    type="button"
                    disabled={!readyToPlay}
                    title={label + " · " + clock(s.first / fps)}
                    aria-label={label}
                    aria-current={active === s ? "step" : undefined}
                    className={s.kind + (active === s ? " current" : "")}
                    style={{
                      left: (100 * s.first) / film.frameCount + "%",
                      width: (100 * s.frames) / film.frameCount + "%",
                    }}
                    onClick={() => seek(s.first / fps)}
                  >
                    {s.kind === "travel" ? (
                      <>
                        <span>{a.code || a.name}</span>
                        <Symbol size={15} />
                        <span>{b.code || b.name}</span>
                      </>
                    ) : (
                      <span>
                        {s.kind === "transition" ? "Transition" : label}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <input
              aria-label="Timeline"
              type="range"
              min={0}
              step="any"
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  seek(now + (e.key === "ArrowLeft" ? -1 : 1) / fps);
                }
              }}
              max={film.duration || 1}
              value={now}
              disabled={!readyToPlay}
              aria-valuetext={clock(now) + " of " + clock(film.duration)}
              onChange={(e) => seek(+e.target.value)}
            />
            <b className="head" style={{ left: percent + "%" }} />
          </div>
        </div>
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
      </main>
      {roads.consent && (
        <Modal
          title="Use real roads for ground legs?"
          close={() => decide(false)}
        >
          <p>
            Only the start and end coordinates of each leg are sent to the
            routing service.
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
      )}
      {panel === "Settings" && <Settings close={close} />}
      {panel === "Map credits" && (
        <Modal title={panel} close={close}>
          <p>
            Map data from Natural Earth and OurAirports. Adapted{" "}
            <a href="https://www.solarsystemscope.com/textures/">
              Solar System Scope
            </a>{" "}
            Earth day texture and{" "}
            <a href="https://www.geonames.org/">GeoNames</a> cities under{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>
            . Relief and ocean depth adapted from NOAA NCEI ETOPO 2022.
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
          <p>{settings.credit}</p>
          <p>
            <a href="./third-party.txt" target="_blank">
              Software licenses
            </a>
          </p>
        </Modal>
      )}
      {panel === "Projects" && (
        <Modal title="Projects" close={close}>
          <div className="projectHistory">
            <Icon title="Undo last edit" disabled={!past.length} onClick={undo}>
              <Undo2 />
            </Icon>
            <Icon
              title="Redo last edit"
              disabled={!future.length}
              onClick={redo}
            >
              <Redo2 />
            </Icon>
          </div>
          <label className="field">
            Project name
            <input value={title} onChange={(e) => rename(e.target.value)} />
          </label>
          <div className="row">
            <button
              className="secondary"
              onClick={() => {
                switchTo(project(undefined, []));
                seek(0);
                select(0);
                close();
              }}
            >
              <Plus size={16} />
              New project
            </button>
            <button
              className="primary"
              disabled={!title.trim()}
              onClick={() => {
                change({ name: title });
                close();
              }}
            >
              Rename
            </button>
          </div>
          <div className="results">
            {(projects.length ? projects : [trip]).map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  switchTo(t);
                  seek(0);
                  close();
                }}
              >
                <FolderOpen size={18} />
                {t.name}
                {t.id === trip.id && <Check size={15} />}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {panel === "Export video" && (
        <Modal title={panel} close={close} busy={busy}>
          <p>
            {name} · {o.aspect} · {clock(film.duration)} · H.264 MP4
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
                onChange={(e) =>
                  change({ options: { ...o, fps: +e.target.value } })
                }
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
            onChange={(enabled) =>
              configure({ ...settings, antialias: enabled })
            }
          />
          <p>
            {output.width} × {output.height} ·{" "}
            {o.sound ? "With music" : "Silent"} · Rendered on this device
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
                <button
                  className="secondary"
                  onClick={() => abort.current?.abort()}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <button
              className="primary"
              disabled={!readyToPlay}
              onClick={download}
            >
              <Download size={17} />
              {loading || "Download MP4"}
            </button>
          )}
          {!studio && !loading && msg && <p role="alert">{msg}</p>}
          {error && <p role="alert">{error}</p>}
        </Modal>
      )}
      {panel === "Export complete" && (
        <Modal title={panel} close={close}>
          <CheckCircle2 color="#23a57e" />
          <p>Your MP4 is ready. The download has started.</p>
          <p>
            Include the{" "}
            <a href="./credits.txt" target="_blank">
              map and imagery credits
            </a>{" "}
            when sharing it. {settings.credit}
          </p>
          <button className="primary" onClick={close}>
            Done
          </button>
        </Modal>
      )}
      {perf && <CommitProbe />}
    </div>
  );
}
// On first visit the page is not yet controlled by the service worker.
// Request access to the directory while other app assets are installing.
async function installOffline() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register("./sw.js");
    if (navigator.serviceWorker.controller) return;
    const installer =
      registration?.installing ?? registration?.waiting ?? registration?.active;
    if (!installer) return;
    return await new Promise<string | undefined>((resolve) => {
      const channel = new MessageChannel();
      const finish = (key?: string) => {
        installer.removeEventListener("statechange", changed);
        channel.port1.close();
        resolve(key);
      };
      const changed = () => {
        if (installer.state === "activated" || installer.state === "redundant")
          finish();
      };
      channel.port1.onmessage = (event) => finish(event.data);
      installer.addEventListener("statechange", changed);
      if (installer.state === "installing")
        installer.postMessage("directory", [channel.port2]);
      changed();
    });
  } catch {
    useStore.setState({
      warning: "Offline installation unavailable. Keep this tab open.",
    });
  }
}
const offline = installOffline();
createRoot(document.getElementById("root")!).render(<App />);
