import { chromium } from "playwright";
import { preview } from "vite";
import fs from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { cpus } from "node:os";

const modes = ["sample", "full", "compare", "smoke", "profile", "export"];
const mode = process.argv[2] ?? "sample";
if (!modes.includes(mode)) throw Error("Choose " + modes.join(", "));
const directory =
  process.argv[3] ??
  (mode === "full" || mode === "compare"
    ? "performance/" + mode
    : "docs/performance/data/local");
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const themes = read("src/data/themes.json");
const track = JSON.parse(
  gunzipSync(fs.readFileSync("scripts/inn-prague.json.gz")),
).map(([lon, lat]) => ({ lon, lat }));
const stops = {
  flight: [
    {
      lat: 40.49341,
      lon: -3.57225,
      name: "Madrid",
      cc: "ES",
      mode: "plane",
      code: "MAD",
    },
    {
      lat: 48.3538,
      lon: 11.7861,
      name: "Munich",
      cc: "DE",
      mode: "plane",
      code: "MUC",
    },
    {
      lat: 13.6811,
      lon: 100.747,
      name: "Bangkok",
      cc: "TH",
      mode: "plane",
      code: "BKK",
    },
    {
      lat: 48.3538,
      lon: 11.7861,
      name: "Munich",
      cc: "DE",
      mode: "plane",
      code: "MUC",
    },
  ],
  car: [
    {
      lat: 47.26266,
      lon: 11.39454,
      name: "Innsbruck",
      cc: "AT",
      mode: "plane",
    },
    {
      lat: 50.08804,
      lon: 14.42076,
      name: "Prague",
      cc: "CZ",
      mode: "car",
      track,
    },
  ],
};
const resolutions = [540, 720, 900, 1080],
  bool = [false, true];
const make = (
  route,
  preview,
  aspect,
  theme,
  effects,
  cities,
  nations,
  phase,
  sound = false,
) => ({
  route,
  preview,
  aspect,
  theme,
  effects,
  cities,
  nations,
  phase,
  sound,
});
const flight = (p) => make("flight", p, "9:16", 0, false, false, false, "far");
const car = (p) => make("car", p, "16:9", 3, true, true, true, "near");
const sample = [
  ...resolutions.map(flight),
  ...resolutions.map(car),
  ...resolutions.map((p, i) =>
    make(
      i % 2 ? "car" : "flight",
      p,
      i % 2 ? "9:16" : "16:9",
      2,
      i >= 2,
      i % 2 === 0,
      i % 2 === 1,
      "overview",
    ),
  ),
  { ...flight(1080), effects: true },
  { ...car(720), cities: false, nations: false },
  { ...flight(540), sound: true },
  { ...car(900), effects: false },
];
const full = [];
for (const route of Object.keys(stops))
  for (const p of resolutions)
    for (const aspect of ["9:16", "16:9"])
      for (const theme of [0, 2, 3])
        for (const effects of bool)
          for (const cities of bool)
            for (const nations of bool)
              for (const phase of ["near", "far", "overview"])
                full.push(
                  make(
                    route,
                    p,
                    aspect,
                    theme,
                    effects,
                    cities,
                    nations,
                    phase,
                  ),
                );
const savedSweep =
  mode === "profile" &&
  read(directory + "/manifest.json").cases.length === full.length;
const compare = mode === "compare";
const cases = compare
  ? [flight(1080), car(720)]
  : mode === "full" || savedSweep
    ? full
    : sample;
const server = await preview({
  preview: { host: "127.0.0.1", port: 4198, strictPort: true },
});
let browser, page;
const report = () =>
  page.evaluate(() => {
    const gl = document.querySelector("canvas").getContext("webgl2");
    return {
      gpu: gl.getParameter(
        gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
      ),
      samples: gl.getParameter(gl.SAMPLES),
      timer: !!gl.getExtension("EXT_disjoint_timer_query_webgl2"),
      visible: document.visibilityState,
    };
  });
async function load(c) {
  const theme =
    c.theme === null
      ? undefined
      : {
          ...themes[c.theme],
          ...(c.effects
            ? { ao: 0.3, bloom: 0.2, tilt: 0.54, focus: 0.38, vignette: 0.25 }
            : { ao: 0, bloom: 0, tilt: 0, focus: 0, vignette: 0 }),
        };
  const options = {
    // Keep the recorded benchmark workload stable as editor defaults evolve.
    pace: 4.5,
    minLeg: 1,
    maxLeg: 7,
    transition: 0.45,
    outro: 4.8,
    overviewTitle: "",
    vehicleFade: 0.2,
    scale: 1,
    zoom: 0.6,
    highlight: { fadeIn: 0.4, hold: 2.5, fadeOut: 0.6 },
    aspect: c.aspect,
    cities: c.cities,
    nations: c.nations,
    sound: c.sound,
  };
  if (theme)
    Object.assign(options, {
      theme,
      zoom: c.phase === "near" ? 2.2 : c.phase === "far" ? 0.3 : 0.6,
    });
  await page.evaluate(
    async ({ stops, options, preview }) => {
      localStorage.setItem("settings", JSON.stringify({ preview }));
      const db = await new Promise((resolve, reject) => {
        const q = indexedDB.open("keyval-store");
        q.onsuccess = () => resolve(q.result);
        q.onerror = () => reject(q.error);
      });
      await new Promise((resolve, reject) => {
        const tx = db.transaction("keyval", "readwrite");
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
        tx.objectStore("keyval").put(
          [{ id: "bench", name: "Travel Wrapped", stops, options }],
          "trips",
        );
      });
      db.close();
    },
    { stops: stops[c.route], preview: c.preview, options },
  );
  await page.reload();
  await ready();
  const dims = await page
    .locator("canvas")
    .evaluate((el) => [el.width, el.height]);
  if (
    Math.min(...dims) !== c.preview ||
    dims[0] < dims[1] !== (c.aspect === "9:16")
  )
    throw Error("Unexpected preview " + dims);
}
async function ready() {
  await page.waitForSelector('[aria-label="Play"]:enabled', { timeout: 90000 });
  await page.evaluate(() => document.fonts.ready);
}
async function play(c, ms) {
  return page.evaluate(
    async ({ phase, ms }) => {
      const api = window.__twPerf;
      const frames = [],
        scores = [];
      const overview = phase === "overview";
      const ui = (label) =>
        document.querySelector('[aria-label="' + label + '"]');
      const next = () => new Promise((r) => requestAnimationFrame(r));
      let duration = 0;
      const deadline = performance.now() + ms * 4 + 30000;
      let lost = false;
      const hidden = () => {
        lost = true;
      };
      document.addEventListener("visibilitychange", hidden);
      try {
        while (duration < ms) {
          if (lost || document.hidden || performance.now() > deadline)
            throw Error("Playback stalled or tab hidden");
          const slider = ui("Timeline");
          const start = overview ? Number(slider.max) - 4.8 : 0;
          Object.getOwnPropertyDescriptor(
            HTMLInputElement.prototype,
            "value",
          ).set.call(slider, String(start));
          slider.dispatchEvent(new Event("input", { bubbles: true }));
          await next();
          await next();
          api.rows = [];
          api.scores = [];
          api.capture = true;
          ui("Play").click();
          await next();
          while (ui("Pause")) {
            await next();
            const f = api.rows.at(-1),
              first = api.rows[0];
            if (
              (f &&
                (f.overview !== +overview || duration + f.t - first.t >= ms)) ||
              performance.now() > deadline
            )
              break;
          }
          api.capture = false;
          ui("Pause")?.click();
          await next();
          const chunk = api.rows.filter((f) => f.overview === +overview);
          // No pause, seek or first draw intervals in the measured window.
          if (chunk.length >= 2) {
            duration += chunk.at(-1).t - chunk[0].t;
            frames.push(...chunk.slice(1));
          }
          scores.push(...api.scores);
        }
        for (let i = 0; i < 8; i++) {
          await next();
          api.poll();
          if (frames.at(-1).gpu != null) break;
        }
        if (lost || document.hidden || frames.some((f) => f.hidden))
          throw Error("Tab hidden during trial");
        return { duration, frames, scores };
      } finally {
        api.capture = false;
        document.removeEventListener("visibilitychange", hidden);
      }
    },
    { phase: c.phase, ms },
  );
}
const save = (name, data) => {
  const file = directory + "/" + name;
  fs.writeFileSync(
    file + ".tmp",
    name.endsWith(".gz")
      ? gzipSync(JSON.stringify(data))
      : JSON.stringify(data, null, 2) + "\n",
  );
  fs.renameSync(file + ".tmp", file);
};
try {
  browser = await chromium.launch({ channel: "chromium", headless: compare });
  page = await browser.newPage({
    serviceWorkers: "block",
    viewport: { width: 1360, height: 840 },
  });
  page.on("pageerror", (err) => console.error(err.message));
  await page.goto("http://127.0.0.1:4198/?perf=1&finish=1");
  await ready();
  await page.bringToFront();
  const env = {
    version: browser.version(),
    cpu: cpus()[0].model,
    ...(await report()),
    build: createHash("sha256")
      .update(fs.readFileSync("dist/sw.js"))
      .digest("hex"),
  };
  const idle = await page.evaluate(async () => {
    let t = [];
    for (let i = 0; i <= 60; i++)
      t.push(await new Promise((r) => requestAnimationFrame(r)));
    return 60000 / (t.at(-1) - t[0]);
  });
  console.log(env, idle, mode, cases.length);
  if (mode === "smoke") {
    for (const c of [sample[3], sample[5], sample[9]]) {
      await load(c);
      const result = await play(c, 1600);
      console.log(
        c,
        result.duration,
        result.frames.length,
        result.frames.at(-3),
      );
      await page.screenshot({ path: ".cache/hud.jpg" });
    }
  } else {
    fs.mkdirSync(directory, { recursive: true });
    const manifest = compare
      ? { env, cases, trialMs: 6900, headless: true }
      : { env, cases };
    if (fs.existsSync(directory + "/manifest.json")) {
      if (
        JSON.stringify(read(directory + "/manifest.json")) !==
        JSON.stringify(manifest)
      )
        throw Error(
          "Build, machine or cases changed. Choose a fresh results directory.",
        );
    } else save("manifest.json", manifest);
    if (compare || mode === "sample" || mode === "full") {
      // Interleave resolution sweeps to avoid always measuring high resolutions last.
      const order =
        mode === "full" || compare
          ? cases.map((_, i) => i)
          : [0, 7, 9, 2, 4, 10, 1, 6, 11, 3, 5, 8, 12, 13, 14, 15];
      for (const i of order) {
        let warm = false;
        for (let run = 1; run <= 3; run++) {
          const file = i + 1 + "-" + run + ".json.gz";
          if (fs.existsSync(directory + "/" + file)) continue;
          if (!warm) {
            await load(cases[i]);
            await play(cases[i], 1600);
            warm = true;
          }
          const result = await play(cases[i], manifest.trialMs ?? 20000);
          save(file, { id: i + 1, run, idle, ...result });
          console.log(
            new Date().toISOString(),
            file,
            result.frames.length,
            ((1000 * result.frames.length) / result.duration).toFixed(2),
            "fps",
            result.frames.filter((f) => f.gpu !== undefined).length,
            "gpu",
          );
        }
      }
    } else await profiles();
  }
} finally {
  await browser?.close();
  await server.close();
}

// CDP runs are separate from the matrix. Never combine trace times with the three trials.
async function profiles() {
  const cdp = await page.context().newCDPSession(page);
  const send = (name, args) => cdp.send(name, args);
  async function record(name, run) {
    await send("Profiler.enable");
    await send("Profiler.setSamplingInterval", { interval: 1000 });
    await send("Tracing.start", {
      categories:
        "-*,devtools.timeline,disabled-by-default-devtools.timeline,blink.user_timing,v8,disabled-by-default-v8.cpu_profiler,toplevel",
      transferMode: "ReturnAsStream",
      streamFormat: "json",
      streamCompression: "gzip",
    });
    await send("Profiler.start");
    const data = await run();
    const { profile } = await send("Profiler.stop");
    const complete = new Promise((resolve) =>
      cdp.once("Tracing.tracingComplete", resolve),
    );
    await send("Tracing.end");
    const { stream, dataLossOccurred } = await complete;
    const chunks = [];
    while (true) {
      const part = await send("IO.read", { handle: stream });
      chunks.push(
        Buffer.from(part.data, part.base64Encoded ? "base64" : "utf8"),
      );
      if (part.eof) break;
    }
    await send("IO.close", { handle: stream });
    await send("Profiler.disable");
    if (dataLossOccurred) throw Error("Trace lost events");
    fs.writeFileSync(
      directory + "/" + name + ".trace.json.gz",
      Buffer.concat(chunks),
    );
    save(name + ".cpu.json.gz", profile);
    save(name + ".frames.json.gz", data);
    console.log(
      name,
      profile.samples.length,
      "CPU samples",
      data.frames.length,
      "frames",
    );
  }
  if (mode === "export") {
    await load({ ...flight(1080), theme: null });
    async function run() {
      await page.locator("header .export").click();
      await page.getByLabel("Resolution").selectOption("1080");
      await page.getByLabel("Frame rate").selectOption("30");
      await page.evaluate(() => {
        window.__twPerf.rows = [];
        window.__twPerf.capture = true;
      });
      const saveDownload = page.waitForEvent("download", { timeout: 900000 });
      await page.getByText("Download MP4").click();
      const download = await saveDownload;
      await download.saveAs(".cache/perf-profile.mp4");
      const result = await page.evaluate(() => {
        const api = window.__twPerf;
        api.capture = false;
        api.poll();
        return { video: api.video, frames: api.rows.slice(0, 350) };
      });
      if (
        !result.video.total ||
        result.frames.length !== 350 ||
        result.frames.some(
          (f, i) => Math.abs(f.time - i / 30) > 1e-6 || f.hidden,
        )
      )
        throw Error("Unexpected export frames");
      console.log("1080p", result.video);
      return result;
    }
    fs.mkdirSync(".cache", { recursive: true });
    save("export.json.gz", await run());
    await page.reload();
    await ready();
    await record("export", run);
    return;
  }
  const [slow, fast] = cases
    .map((c, index) => {
      const id = index + 1;
      const rates = [1, 2, 3]
        .map((run) => {
          const { duration, frames } = JSON.parse(
            gunzipSync(
              fs.readFileSync(directory + "/" + id + "-" + run + ".json.gz"),
            ),
          );
          return (frames.length * 1000) / duration;
        })
        .sort((a, b) => a - b);
      return { id, c, fps: rates[1] };
    })
    .sort((a, b) => a.fps - b.fps)
    .filter((_, i) => i === 0 || i === cases.length - 1);
  for (const [name, { id, c, fps }] of [
    ["slow", slow],
    ["fast", fast],
  ]) {
    console.log(name, id, fps);
    await load(c);
    await play(c, 1800);
    await record(name, async () => ({ id, ...(await play(c, 5500)) }));
    await page.screenshot({
      path: directory + "/" + name + ".jpg",
      quality: 86,
    });
    await page.evaluate(() => {
      window.__twPerf.history.length = 0;
    });
    await send("HeapProfiler.enable");
    await send("HeapProfiler.startSampling", {
      samplingInterval: 16384,
      includeObjectsCollectedByMajorGC: true,
      includeObjectsCollectedByMinorGC: true,
    });
    const start = performance.now();
    const memory = await play(c, 3500);
    const elapsed = performance.now() - start;
    const { profile } = await send("HeapProfiler.stopSampling");
    await send("HeapProfiler.disable");
    const draws = await page.evaluate(() => window.__twPerf.history.length);
    save(name + ".heap.json.gz", {
      id,
      elapsed,
      draws,
      intervals: memory.frames.length,
      profile,
    });
    console.log(name, "allocation samples", profile.samples.length);
  }
}
