// Time the production worker, including both message hops, separately from index startup.
import { chromium } from "playwright";
import { preview } from "vite";
import { readdirSync, statSync } from "node:fs";
const asset = readdirSync("dist/assets").find((n) =>
  /^places\.worker-.*\.js$/.test(n),
);
if (!asset) throw Error("Run npm run build first");
const server = await preview({
  preview: { port: 4196, host: "127.0.0.1", strictPort: true },
});
let browser;
try {
  browser = await chromium.launch({ channel: "chromium", headless: true });
  const page = await browser.newPage();
  const base = "http://127.0.0.1:4196/";
  await page.goto(base + "credits.txt");
  const start = await page.evaluate(async (asset) => {
    const t = performance.now();
    const worker = new Worker("./assets/" + asset, { type: "module" });
    window.searchWorker = worker;
    await new Promise((resolve, reject) => {
      worker.onerror = reject;
      worker.onmessage = ({ data }) =>
        data.cities ? resolve() : reject(Error("Startup failed"));
      worker.postMessage({ base: new URL("./", document.baseURI).href });
    });
    return performance.now() - t;
  }, asset);
  await page.context().setOffline(true);
  const results = await page.evaluate(async () => {
    const worker = window.searchWorker;
    const measures = [];
    let id = 0;
    for (const name of [
      "Hallstatt",
      "Hallstatt, Austria",
      "Hallsatt",
      "Liechtenstein",
      "Lichtenstein",
      "Munchen",
      "MUC",
      "DEU",
      "Deutschland",
      "Alemania",
      "Salzburg",
      "Innsbruck",
      "Santa Cruz, Spain",
      "Paris TX",
      "Georgia",
      "qzxzqqxzz",
    ]) {
      for (let i = 1; i <= name.length; i++) {
        const term = name.slice(0, i);
        const time = await new Promise((resolve, reject) => {
          worker.onmessage = ({ data }) => {
            if (data.id !== id) return;
            if (data.error) reject(Error(term));
            resolve(performance.now() - t);
          };
          const t = performance.now();
          worker.postMessage({
            values: [term],
            id: ++id,
            previous: { lat: 48.14, lon: 11.58 },
          });
        });
        measures.push({ term, time });
      }
    }
    return measures.sort((a, b) => a.time - b.time);
  });
  const slow = results.filter((x) => x.time >= 50);
  console.log({
    browser: browser.version(),
    bytes: ["cities.tsv.gz", "places.json", "airports.json.gz"].reduce(
      (n, f) => n + statSync("dist/" + f).size,
      0,
    ),
    startupMs: start,
    count: results.length,
    median: results[Math.floor(results.length / 2)].time,
    p95: results[Math.ceil(results.length * 0.95) - 1].time,
    max: results.at(-1),
    overBudget: slow,
  });
  if (slow.length) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
