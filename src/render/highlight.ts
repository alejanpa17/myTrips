import { CanvasTexture, Vector4, type Vector3 } from "three";
import { geo, rad } from "@/story/timeline";
import type { Country } from "./atlas";

// A mask in longitude/latitude is sampled by the terrain shader itself.
// Red carries coverage, green the outline and blue a wider border glow.
export function highlightMask(nations: Country[], shapes: Path2D[]) {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext("2d")!;
  const texture = new CanvasTexture(canvas);
  const bounds = new Vector4(0, 0, 1, 1);
  const strokes = nations.map(({ paths }) => {
    const edges = new Path2D();
    for (const path of paths) {
      edges.moveTo(path[0], path[1]);
      for (let i = 2; i < path.length; i += 2) {
        const x = path[i],
          y = path[i + 1];
        if (x === path[i - 2] && (x === 0 || x === 4096)) edges.moveTo(x, y);
        else edges.lineTo(x, y);
      }
    }
    return edges;
  });
  let last = "";
  function update(ids: string[], normal: Vector3, distance: number) {
    const { lat, lon } = geo(normal);
    const height = Math.min(2048, 2 ** Math.ceil(Math.log2(distance * 1550)));
    const width = Math.min(
      4096,
      (2 * height) / Math.max(0.15, Math.cos(lat * rad)),
    );
    const x =
      width === 4096
        ? 0
        : (Math.round(((lon / 360 + 0.5) * 4096 * 4) / width) * width) / 4 -
          width / 2;
    const y =
      height === 2048
        ? 0
        : (Math.round(((0.5 - lat / 180) * 2048 * 4) / height) * height) / 4 -
          height / 2;
    const key = [...ids, x, y, width, height].join();
    if (last === key) return;
    last = key;
    bounds.set(x / 4096, 1 - (y + height) / 2048, 4096 / width, 2048 / height);
    ctx.resetTransform();
    ctx.fillStyle = "black";
    ctx.fillRect(0, 0, 2048, 1024);
    ctx.lineJoin = "round";
    const px = height / 1024;
    for (const shift of [0, -4096, 4096]) {
      if (shift + 4096 < x || shift > x + width) continue;
      ctx.setTransform(
        2048 / width,
        0,
        0,
        1024 / height,
        ((shift - x) * 2048) / width,
        (-y * 1024) / height,
      );
      ctx.fillStyle = "#f00";
      nations.forEach(({ id }, i) => {
        if (ids.includes(id)) ctx.fill(shapes[i], "evenodd");
      });
    }
    ctx.globalCompositeOperation = "lighter";
    for (const shift of [0, -4096, 4096]) {
      if (shift + 4096 < x || shift > x + width) continue;
      ctx.setTransform(
        2048 / width,
        0,
        0,
        1024 / height,
        ((shift - x) * 2048) / width,
        (-y * 1024) / height,
      );
      nations.forEach(({ id }, i) => {
        if (!ids.includes(id)) return;
        for (const radius of [10, 6, 3]) {
          ctx.lineWidth = px * radius;
          ctx.strokeStyle = "#000037";
          ctx.stroke(strokes[i]);
        }
        ctx.lineWidth = px * 1.35;
        ctx.strokeStyle = "#0f0";
        ctx.stroke(strokes[i]);
      });
    }
    ctx.globalCompositeOperation = "source-over";
    texture.needsUpdate = true;
  }
  return { bounds, texture, update };
}
