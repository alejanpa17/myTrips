type Row = Record<string, number>;
type GL = WebGL2RenderingContext;
const now = () => performance.now();

function monitor(params: URLSearchParams) {
  const hud = document.createElement("pre");
  hud.style.cssText =
    "position:fixed;top:6px;left:6px;z-index:99999;background:#041329ea;color:white;padding:10px;font:11px/1.35 monospace;pointer-events:none;margin:0";
  hud.textContent = "Waiting for frames";
  document.body.append(hud);
  const history: Row[] = [];
  let row: Row = {},
    last = 0,
    updated = 0,
    render = 0,
    react = 0,
    commits = 0,
    ticks = 0;
  let gl: GL,
    timer: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null,
    sync = false;
  let pending: { query: WebGLQuery; frame: Row }[] = [],
    active: WebGLQuery | null = null;
  const start = (name: string) => performance.mark("tw:" + name);
  function end(name: string) {
    const key = "tw:" + name;
    row[name] = performance.measure(key, key).duration;
    performance.clearMeasures(key);
    performance.clearMarks(key);
  }
  function poll() {
    if (!timer || !pending.length) return;
    const invalid = gl.getParameter(timer.GPU_DISJOINT_EXT);
    while (pending.length) {
      const { query, frame } = pending[0];
      if (!invalid && !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE))
        break;
      if (!invalid)
        frame.gpu = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(query);
      pending.shift();
    }
  }
  function display() {
    const frames = history.filter((f) => f.dt > 0);
    const lines = ["Last " + frames.length + "        avg     p95"];
    for (const k of [
      "fps",
      "dt",
      "js",
      "react",
      "submit",
      "gpu",
      "calls",
      "triangles",
      "textures",
      "labels",
      "projected",
    ]) {
      const a = frames
        .map((f) => (k === "fps" ? 1000 / f.dt : f[k]))
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      const mean =
        k === "fps"
          ? (1000 * frames.length) / frames.reduce((s, f) => s + f.dt, 0)
          : a.reduce((s, v) => s + v, 0) / a.length;
      const format = (v: number) =>
        (Number.isFinite(v) ? v.toFixed(v >= 1000 ? 0 : 1) : "—").padStart(8);
      lines.push(
        k.padEnd(10) + format(mean) + format(a[Math.ceil(0.95 * a.length) - 1]),
      );
    }
    hud.textContent =
      lines.join("\n") +
      "\nms · " +
      (timer ? "GPU timer" : sync ? "finish estimate" : "GPU unavailable");
  }
  const api = {
    start,
    end,
    poll,
    history,
    capture: false,
    rows: [] as Row[],
    scores: [] as number[],
    video: {} as Row,
    setup(context: GL, ink: HTMLCanvasElement) {
      gl = context;
      pending = [];
      timer = gl.getExtension("EXT_disjoint_timer_query_webgl2");
      sync = !timer && params.get("finish") === "1";
      // CanvasTexture.needsUpdate only sets a flag. Time the real WebGL call.
      for (const name of ["texImage2D", "texSubImage2D"] as const) {
        Object.defineProperty(gl, name, {
          configurable: true,
          value: new Proxy(gl[name] as Function, {
            apply(fn, self, args) {
              if (args.at(-1) !== ink) return Reflect.apply(fn, self, args);
              start("overlay upload");
              try {
                return Reflect.apply(fn, self, args);
              } finally {
                end("overlay upload");
              }
            },
          }),
        });
      }
    },
    beforeReact() {
      render = now();
    },
    commit() {
      react += now() - render;
      commits++;
    },
    tick() {
      ticks++;
    },
    begin(time: number) {
      poll();
      const t = now();
      row = {
        t,
        time,
        dt: last ? t - last : 0,
        react,
        commits,
        ticks,
        labels: 0,
        projected: 0,
        calls: 0,
        triangles: 0,
        hidden: Number(document.hidden),
      };
      react = commits = ticks = 0;
      last = t;
      start("film.frame");
      return row;
    },
    passes() {
      if (timer && pending.length < 64) {
        active = gl.createQuery();
        if (active) gl.beginQuery(timer.TIME_ELAPSED_EXT, active);
      } else if (sync) {
        gl.finish();
        start("gpu");
      }
    },
    count(info: {
      render: { calls: number; triangles: number };
      memory: { textures: number };
    }) {
      row.calls += info.render.calls;
      row.triangles += info.render.triangles;
      row.textures = info.memory.textures;
    },
    done() {
      if (active && timer) {
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        pending.push({ query: active, frame: row });
        active = null;
      } else if (sync) {
        gl.finish();
        end("gpu");
      }
      row.draw = now() - row.t;
      row.submit = row["terrain pass"] + row["scene pass"];
      row.js = row.draw - row.submit;
      history.push(row);
      if (history.length > 120) history.shift();
      if (api.capture) api.rows.push(row);
      if (row.t - updated > 500) {
        display();
        updated = row.t;
      }
    },
    add(name: string, s: number) {
      api.video[name] = (api.video[name] ?? 0) + now() - s;
    },
    clock: now,
  };
  Object.assign(window, { __twPerf: api });
  return api;
}

const params =
  typeof window !== "undefined"
    ? new URLSearchParams(location.search)
    : undefined;
export const perf = params?.get("perf") === "1" ? monitor(params) : undefined;
