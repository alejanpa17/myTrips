import { CanvasTexture, Vector3, Vector4 } from "three";
import { geo, rad } from "@/story/timeline";
import type { Atlas } from "./atlas";
import type { Options } from "@/state/config";

export function vectorPaths(groups: Float32Array[][]) {
  return groups.map((paths) => {
    const line = new Path2D();
    for (const path of paths) {
      line.moveTo(path[0], path[1]);
      for (let i = 2; i < path.length; i += 2)
        line.lineTo(path[i], path[i + 1]);
    }
    return line;
  });
}

// Redraw the same MVT paths at regional scale. Snap the bounds, never the subject.
// A texture includes a gutter so new views can enter without a hard edge.
export function inset(data: Atlas, countries: Path2D[]) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d")!;
  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 4;
  const bounds = new Vector4(0, 0, 1, 1);
  const admin = vectorPaths(data.paths.admin),
    rivers = vectorPaths(data.paths.rivers),
    lakes = vectorPaths(data.paths.lakes);
  let last = "";
  function update(
    o: Options,
    colors: string[],
    normal: Vector3,
    distance: number,
  ) {
    if (distance > 0.36) return;
    const t = o.theme,
      political = t.style === 5;
    const { lat, lon } = geo(normal);
    const side = 2 ** Math.ceil(Math.log2(distance * 1550));
    const width = Math.min(4096, side / Math.max(0.125, Math.cos(lat * rad)));
    const x =
      (Math.round(((lon / 360 + 0.5) * 4096 * 4) / width) * width) / 4 -
      width / 2;
    const y =
      (Math.round(((0.5 - lat / 180) * 2048 * 4) / side) * side) / 4 - side / 2;
    const key = JSON.stringify([
      x,
      y,
      width,
      side,
      political,
      political ? colors : [],
      o.borders,
      o.admin,
      o.rivers,
      o.lakes,
      t.border,
      t.ocean,
      t.outline,
    ]);
    if (last === key) return;
    last = key;
    bounds.set(x / 4096, 1 - (y + side) / 2048, 4096 / width, 2048 / side);
    const size = 1280;
    if (canvas.width !== size) {
      texture.dispose();
      canvas.width = canvas.height = size;
    }
    ctx.resetTransform();
    ctx.clearRect(0, 0, size, size);
    if (political) {
      ctx.fillStyle = t.ocean;
      ctx.fillRect(0, 0, size, size);
    }
    for (const offset of [
      0,
      ...(x < 0 ? [-4096] : []),
      ...(x + width > 4096 ? [4096] : []),
    ]) {
      ctx.setTransform(
        size / width,
        0,
        0,
        size / side,
        ((offset - x) * size) / width,
        (-y * size) / side,
      );
      const px = side / size;
      ctx.lineJoin = "round";
      if (political) {
        countries.forEach((shape, i) => {
          ctx.fillStyle = colors[i];
          ctx.fill(shape, "evenodd");
        });
      }
      ctx.strokeStyle = t.border;
      ctx.lineWidth = px * 1.6;
      ctx.globalAlpha = t.outline;
      if (o.borders) for (const path of countries) ctx.stroke(path);
      ctx.globalAlpha = 0.44;
      ctx.lineWidth = px;
      if (o.admin) for (const path of admin) ctx.stroke(path);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ctx.fillStyle = t.ocean;
      ctx.lineWidth = px * 2;
      if (o.rivers) for (const path of rivers) ctx.stroke(path);
      if (o.lakes) for (const path of lakes) ctx.fill(path, "evenodd");
    }
    texture.needsUpdate = true;
  }
  return { bounds, texture, update };
}
