import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { SourceMap } from "node:module";
import path from "node:path";

const archive = "docs/performance/data";
const directory =
  process.argv[2] ??
  (fs.existsSync(archive + "/local/manifest.json")
    ? archive + "/local"
    : archive);
const file = (name) => path.join(directory, name);
const exists = (name) => fs.existsSync(file(name));
const data = (name) =>
  JSON.parse(gunzipSync(fs.readFileSync(file(name + ".json.gz"))));
const { cases, trialMs = 20000 } = JSON.parse(
  fs.readFileSync(file("manifest.json")),
);
const sum = (a) => a.reduce((s, n) => s + n, 0);
const mean = (a) => sum(a) / a.length;
const percentile = (a, p) =>
  [...a].sort((a, b) => a - b)[Math.ceil(p * a.length) - 1];
const median = (a) => percentile(a, 0.5);
const fmt = (x) => (Number.isFinite(x) ? x.toFixed(2) : "—");
const keys = [
  "dt",
  "js",
  "gpu",
  "react",
  "draw",
  "submit",
  "map.update",
  "surface/relief sampling",
  "normals",
  "overlayHits",
  "overlayUploads",
  "overlayPixels",
  "overlay upload",
  "terrain pass",
  "scene pass",
  "lines",
  "story()",
  "night lights",
  "label layout",
  "vehicle animate/traverse",
  "film.frame",
  "framing",
  "calls",
  "triangles",
  "textures",
  "projected",
  "labels",
  "distance",
  "commits",
  "ticks",
];
function summarize({ frames, duration, scores = [] }) {
  const values = (k) => frames.map((f) => f[k] ?? 0);
  const dt = values("dt");
  const gpu = frames.filter((f) => Number.isFinite(f.gpu)).map((f) => f.gpu);
  const stats = Object.fromEntries(keys.map((k) => [k, mean(values(k))]));
  return {
    ...stats,
    fps: 1000 / mean(dt),
    p50: median(dt),
    p95: percentile(dt, 0.95),
    gpu: mean(gpu),
    gpuN: gpu.length,
    duration,
    n: frames.length,
    score: mean(scores),
    maxScore: Math.max(...scores),
    scores: scores.length,
    mesh: stats["surface/relief sampling"] + stats.normals,
    meshPct:
      (100 * (stats["surface/relief sampling"] + stats.normals)) / stats.dt,
    mapOther:
      stats["map.update"] - stats["surface/relief sampling"] - stats.normals,
    sceneOther: stats["scene pass"] - stats["overlay upload"],
    outside: stats.dt - stats.draw,
    at30: (100 * dt.filter((x) => x <= 1000 / 30).length) / dt.length,
    at60: (100 * dt.filter((x) => x <= 1000 / 60).length) / dt.length,
    maxLabels: Math.max(...values("labels")),
    maxProjected: Math.max(...values("projected")),
    distanceMin: Math.min(...values("distance")),
    distanceMax: Math.max(...values("distance")),
  };
}
const summary = [];
for (const [i, c] of cases.entries()) {
  const id = i + 1;
  const runs = [];
  for (let run = 1; run <= 3; run++) {
    const name = id + "-" + run;
    if (!exists(name + ".json.gz")) continue;
    const d = data(name);
    if (
      d.id !== id ||
      d.run !== run ||
      d.duration < trialMs ||
      Math.abs(sum(d.frames.map((f) => f.dt)) - d.duration) > 0.01 ||
      d.frames.some(
        (f) =>
          f.hidden ||
          f.dt <= 0 ||
          f.overview !== Number(c.phase === "overview"),
      )
    )
      throw Error("Invalid trial " + name);
    runs.push(summarize(d));
  }
  if (runs.length < 3) continue;
  const stats = Object.fromEntries(
    Object.keys(runs[0]).map((k) => [k, median(runs.map((r) => r[k]))]),
  );
  summary.push({ id, c, runs, stats });
}
console.log("Cases", summary.length, "/", cases.length);
const markdown = [
  "| ID | Route | Shape | Theme | Camera | px | FX | City | Country | Audio | FPS | p50 | p95 | JS | GPU | Mesh | React | Submit |",
  "|---|---|---|---|---|---:|---|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|",
];
for (const { id, c, stats: s } of summary) {
  const cells = [
    id,
    c.route,
    c.aspect,
    { 0: "Atlas", 2: "Mini", 3: "Dark" }[c.theme],
    c.phase,
    c.preview,
    ...[c.effects, c.cities, c.nations, c.sound].map((v) => (v ? "on" : "off")),
    ...[s.fps, s.p50, s.p95, s.js, s.gpu, s.mesh, s.react, s.submit].map(fmt),
  ];
  markdown.push("| " + cells.join(" | ") + " |");
}
const runs = summary.flatMap((s) => s.runs);
console.log(
  "Draws",
  sum(runs.map((r) => r.n)),
  "GPU readings",
  sum(runs.map((r) => r.gpuN)),
  "Seconds",
  sum(runs.map((r) => r.duration)) / 1000,
);
fs.writeFileSync(file("matrix.md"), markdown.join("\n") + "\n");
fs.writeFileSync(
  file("summary.json"),
  JSON.stringify(
    summary,
    (_, v) => (typeof v === "number" ? Math.round(v * 10000) / 10000 : v),
    2,
  ) + "\n",
);

const maps = new Map();
function source(frame) {
  const base = path.basename(frame.url || "");
  const map = "dist/assets/" + base + ".map";
  if (!fs.existsSync(map)) return frame.functionName || base || "(anonymous)";
  if (!maps.has(map)) {
    const raw = JSON.parse(fs.readFileSync(map));
    maps.set(map, { raw, index: new SourceMap(raw) });
  }
  const { raw, index } = maps.get(map);
  const m = index.findEntry(frame.lineNumber, frame.columnNumber);
  if (!m.originalSource) return frame.functionName;
  const content = raw.sourcesContent[raw.sources.indexOf(m.originalSource)];
  const text = content?.split("\n")[m.originalLine]?.trim().slice(0, 95);
  return [
    path.basename(m.originalSource) + ":" + (m.originalLine + 1),
    frame.functionName,
    text,
  ].join(" ");
}

for (const tag of ["slow", "fast", "export"]) {
  if (!exists(tag + ".trace.json.gz")) continue;
  const { frames, id, video } = data(tag + ".frames");
  const profile = data(tag + ".cpu");
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const totals = new Map();
  for (const [i, node] of profile.samples.entries()) {
    const f = byId.get(node).callFrame;
    const key = [f.url, f.functionName, f.lineNumber, f.columnNumber].join("/");
    const entry = totals.get(key) ?? { f, ms: 0 };
    entry.ms += profile.timeDeltas[i] / 1000;
    totals.set(key, entry);
  }
  const top = [...totals.values()]
    .sort((a, b) => b.ms - a.ms)
    .slice(0, 22)
    .map(({ f, ms }) => ({
      fn: source(f),
      ms,
      percent: (100 * ms * 1000) / (profile.endTime - profile.startTime),
    }));
  const { traceEvents: events } = data(tag + ".trace");
  const main =
    events.find((e) => e.name === "tw:film.frame") ??
    events.find((e) => e.name === "FunctionCall");
  const complete = events.filter(
    (e) => e.pid === main.pid && e.tid === main.tid && e.ph === "X",
  );
  const tasks = complete
    .filter((e) => e.name === "RunTask")
    .sort((a, b) => b.dur - a.dur);
  const gc = complete.filter(
    (e) => e.name === "MinorGC" || e.name === "MajorGC",
  );
  const ms = (e) => e.dur / 1000;
  const marks = events.filter(
    (e) =>
      e.name === "tw:film.frame" && e.pid === main.pid && e.tid === main.tid,
  );
  const kinds = [...new Set(marks.map((e) => e.ph))];
  const result = {
    id,
    frames: frames.length,
    video,
    wall: (profile.endTime - profile.startTime) / 1000,
    top,
    marks: kinds.map((ph) => [ph, marks.filter((e) => e.ph === ph).length]),
    tasks: tasks.length,
    long: tasks.filter((e) => ms(e) > 50).length,
    longest: tasks.slice(0, 5).map((t) => ({
      ms: ms(t),
      start: (t.ts - main.ts) / 1000,
      inside: [
        ...new Set(
          events
            .filter(
              (e) =>
                e.name.startsWith("tw:") && e.ts >= t.ts && e.ts < t.ts + t.dur,
            )
            .map((e) => e.name),
        ),
      ],
    })),
    gc: {
      minor: gc.filter((e) => e.name === "MinorGC").length,
      major: gc.filter((e) => e.name === "MajorGC").length,
      total: sum(gc.map(ms)),
      max: Math.max(0, ...gc.map(ms)),
      freed: sum(
        gc.map(
          (e) =>
            (e.args?.usedHeapSizeBefore ?? 0) -
            (e.args?.usedHeapSizeAfter ?? 0),
        ),
      ),
    },
  };
  if (exists(tag + ".heap.json.gz")) {
    const { elapsed, draws, profile: h } = data(tag + ".heap");
    const allocations = [];
    function walk(n) {
      if (n.selfSize) allocations.push(n);
      for (const child of n.children) walk(child);
    }
    walk(h.head);
    const bytes = sum(allocations.map((n) => n.selfSize));
    result.heap = {
      elapsed,
      draws,
      bytes,
      samples: h.samples.length,
      bytesPerSecond: (bytes * 1000) / elapsed,
      sampleSizes: h.samples.slice(0, 8).map((s) => s.size),
      top: allocations
        .sort((a, b) => b.selfSize - a.selfSize)
        .slice(0, 8)
        .map((n) => ({ fn: source(n.callFrame), bytes: n.selfSize })),
    };
  }
  fs.writeFileSync(
    file(tag + ".analysis.json"),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(tag, id, "long tasks", result.long, "GC ms", result.gc.total);
}
if (exists("export.json.gz")) {
  const { frames, video } = data("export");
  const stats = summarize({ frames, duration: video.total });
  console.log("Export", stats.draw, stats.js, stats.mesh, stats.gpu, video);
}
