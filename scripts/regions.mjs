// Small mountain scenes, not a global pyramid. Reuse tiles across overlapping regions.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const n = 512,
  ids = new Set();
for (const [lon, lat] of [
  [11.39, 47.26],
  [12.14, 46.54],
  [11.52, 48.14],
  [7.2, 62.1],
  [6.5, 60.9],
  [8, 46.55],
  [42.71, 43.04],
]) {
  const x = Math.floor(n * (0.5 + lon / 360)),
    y = Math.floor(
      n * (0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)),
    );
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) ids.add(x + i + (y + j) * n);
}
mkdirSync("public/relief", { recursive: true });
const args = [...ids]
  .filter((id) => !existsSync("public/relief/" + id + ".png"))
  .flatMap((id) => [
    "-o",
    "public/relief/" + id + ".png",
    "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/9/" +
      (id % n) +
      "/" +
      Math.floor(id / n) +
      ".png",
  ]);
if (args.length)
  execFileSync("curl", [
    "--parallel",
    "--parallel-max",
    "5",
    "--retry",
    "2",
    "-fsSL",
    ...args,
  ]);
writeFileSync("src/data/regions.json", JSON.stringify([...ids]));
