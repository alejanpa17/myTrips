import { PMTiles, FileSource } from "pmtiles";
import { VectorTile } from "@mapbox/vector-tile";
import { PbfReader } from "pbf";
import type { Point } from "@/story/timeline";
export type Country = Point & {
  name: string;
  id: string;
  rank: number;
  paths: Float32Array[];
};
export type Atlas = {
  bitmap: ImageBitmap;
  nations: Country[];
  paths: Record<string, Float32Array[][]>;
};
export async function makeAtlas(file: File): Promise<Atlas> {
  const archive = new PMTiles(new FileSource(file));
  const tile = await archive.getZxy(0, 0, 0);
  if (!tile) throw Error("Missing world tile");
  const { layers } = new VectorTile(new PbfReader(new Uint8Array(tile.data)));
  const w = 4096,
    h = w / 2;
  const canvas =
    typeof OffscreenCanvas !== "undefined"
      ? new OffscreenCanvas(w, h)
      : Object.assign(document.createElement("canvas"), {
          width: w,
          height: h,
        });
  const ctx = canvas.getContext("2d", { willReadFrequently: true })! as
    CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  const nations: Country[] = [];
  const extra: Atlas["paths"] = { admin: [], lakes: [], rivers: [] };
  const out = ctx.createImageData(w, h);
  for (let i = 3; i < out.data.length; i += 4) out.data[i] = 255;
  for (const [key, channel] of [
    ["countries", 1],
    ["admin", 0],
    ["rivers", 2],
    ["lakes", 2],
  ] as const) {
    const layer = layers[key];
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, w, h);
    ctx.lineWidth = key === "admin" ? 0.65 : 1.35;
    ctx.strokeStyle = key === "admin" || key === "rivers" ? "#777" : "#fff";
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      const paths: Float32Array[] = [];
      if (key === "countries")
        nations.push({ ...f.properties, paths } as unknown as Country);
      else extra[key].push(paths);
      ctx.beginPath();
      for (const path of f.loadGeometry()) {
        const coords = new Float32Array(path.length * 2);
        paths.push(coords);
        for (let j = 0; j < path.length; j++) {
          const { x, y } = path[j];
          const a = (x * w) / f.extent,
            b =
              h *
              (0.5 -
                Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / f.extent))) /
                  Math.PI);
          coords[2 * j] = a;
          coords[2 * j + 1] = b;
          if (!j) ctx.moveTo(a, b);
          else ctx.lineTo(a, b);
        }
      }
      if (key === "lakes") {
        ctx.fillStyle = "white";
        ctx.fill("evenodd");
      } else ctx.stroke();
    }
    const pixels = ctx.getImageData(0, 0, w, h).data;
    for (let i = 0; i < pixels.length; i += 4)
      out.data[i + channel] = Math.max(out.data[i + channel], pixels[i]);
  }
  return {
    bitmap: await createImageBitmap(out, { imageOrientation: "flipY" }),
    nations,
    paths: extra,
  };
}
export async function loadAtlas(): Promise<Atlas> {
  const file = new File(
    [await (await fetch("./world.pmtiles")).blob()],
    "world.pmtiles",
  );
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined")
    return makeAtlas(file);
  const worker = new Worker(new URL("./atlas.worker.ts", import.meta.url), {
    type: "module",
  });
  return new Promise<Atlas>((resolve) => {
    worker.onmessage = (e) => {
      worker.terminate();
      resolve(e.data);
    };
    worker.onerror = (e) => {
      e.preventDefault();
      worker.terminate();
      resolve(makeAtlas(file));
    };
    worker.postMessage(file);
  });
}
