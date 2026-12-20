import {
  clamp,
  ease,
  unit,
  stopKey,
  distanceUnits,
  formatUnits,
  type Film,
  type Stop,
} from "./timeline";
import { country } from "./places";
import type { Options } from "./config";
import type { PerspectiveCamera, Vector3 } from "three";

export function story(
  ctx: CanvasRenderingContext2D,
  film: Film,
  state: ReturnType<Film["frame"]>,
  time: number,
  o: Options,
  camera: PerspectiveCamera,
  surface: (n: Vector3) => Vector3,
  flags: Map<string, HTMLImageElement>,
  orbit: boolean,
) {
  const { leg, elapsed, overview, card, progress, highlight, intensity } =
    state;
  const m = Math.min(ctx.canvas.width, ctx.canvas.height) / 720;
  const w = ctx.canvas.width / m,
    h = ctx.canvas.height / m;
  const ink = "#fff",
    gold = o.theme.route;
  const occupied: number[][] = [];
  ctx.save();
  ctx.scale(m, m);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  function font(size: number, weight = 800) {
    ctx.font = weight + " " + size + 'px "Manrope Variable",Arial';
  }
  function box(x: number, y: number, width: number, height: number, r: number) {
    const grad = ctx.createLinearGradient(x, y, x + width, y + height);
    grad.addColorStop(0, "#192e46f7");
    grad.addColorStop(1, "#081525f5");
    ctx.fillStyle = grad;
    ctx.strokeStyle = "#d6e8ff40";
    ctx.lineWidth = 1.2;
    ctx.shadowBlur = 15 * m;
    ctx.shadowOffsetY = 4 * m;
    ctx.shadowColor = "#05132654";
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, r);
    ctx.fill();
    ctx.shadowColor = "transparent";
    ctx.stroke();
    occupied.push([(x + width / 2) * m, (y + height / 2) * m, width]);
  }
  function flag(cc: string, x: number, y: number, size: number) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, size, size * 0.75, size * 0.135);
    ctx.clip();
    const image = flags.get(cc);
    if (image) ctx.drawImage(image, x, y, size, size * 0.75);
    else {
      font(size * 0.43);
      ctx.fillStyle = ink;
      ctx.fillText(cc, x + size / 2, y + size * 0.375);
    }
    ctx.restore();
  }
  function project(s: Stop) {
    const n = unit(s),
      p = surface(n);
    if (n.dot(camera.position) <= p.length()) return;
    const q = p.project(camera);
    if (Math.max(Math.abs(q.x), Math.abs(q.y)) > 1) return;
    return { x: ((1 + q.x) * w) / 2, y: ((1 - q.y) * h) / 2 };
  }
  function circle(r: number, fill: string, stroke: string, line: number) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = line;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
  const ending = orbit ? 1 : ease(overview / 1.2);
  const pins = orbit ? film.destinations : state.active;
  const dots = orbit ? [] : state.visited;
  for (const s of dots) {
    const p = project(s);
    if (!p) continue;
    ctx.save();
    ctx.translate(p.x, p.y);
    const previous = film.legs[state.i - 1];
    const shrink =
      previous && stopKey(previous.a) === stopKey(s)
        ? 1 - ease(elapsed / 0.4)
        : 0;
    circle(4.5 + shrink * 5, gold, ink, 2);
    ctx.restore();
  }
  for (const s of pins) {
    const p = project(s);
    if (!p) continue;
    const { x, y } = p;
    const arrival = leg && s === leg.b;
    const appear = arrival && state.i && !orbit ? ease(elapsed / 0.44) : 1;
    const pulse = (arrival ? state.arrivalPulse : time * 0.77) % 1;
    const live = 1 - ending;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(appear, appear);
    ctx.shadowColor = "#07142cb0";
    ctx.shadowBlur = 6 * m;
    if (live) {
      ctx.globalAlpha = (1 - pulse) * live;
      ctx.beginPath();
      ctx.ellipse(0, 0, 11 + 18 * pulse, 8 + 14 * pulse, 0, 0, 2 * Math.PI);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = ink;
      ctx.stroke();
      ctx.globalAlpha = live;
      ctx.strokeStyle = ink;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -12 * live);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.translate(0, -15 * live);
    circle(5 + live * 4, arrival ? gold : "#183b58", ink, 2.6);
    ctx.restore();
    if (ending === 1 && !orbit) continue;
    ctx.save();
    font(23);
    const width = Math.min(ctx.measureText(s.name).width, 285);
    const xx = clamp(x, width / 2 + 14, w - width / 2 - 14);
    const clearance =
      leg && !orbit && state.scale > 0
        ? (arrival
            ? ease((progress - 0.65) / 0.35)
            : 1 - ease(progress / 0.35)) * state.scale
        : 0;
    const offset = 34 + 64 * clearance;
    const yy = [
      y + offset,
      y - offset - 17,
      y + offset + 37,
      y - offset - 54,
    ].find(
      (v) =>
        v > 20 &&
        v < h - 20 &&
        !occupied.some(
          ([a, b, c]) =>
            Math.abs(a / m - xx) < (c + width + 18) / 2 &&
            Math.abs(v - b / m) < 34,
        ),
    );
    if (yy !== undefined) {
      ctx.globalAlpha =
        appear * (orbit ? 1 : live) * ease(Math.min(x, w - x, y, h - y) / 24);
      ctx.shadowColor = "#061226";
      ctx.shadowBlur = 6 * m;
      ctx.shadowOffsetY = 1.5 * m;
      ctx.fillStyle = ink;
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#06122663";
      ctx.strokeText(s.name, xx, yy, 285);
      ctx.fillText(s.name, xx, yy, 285);
      occupied.push([xx * m, yy * m, width]);
    }
    ctx.restore();
  }
  if (!orbit && card > 0) {
    const p = project(leg.b);
    if (p) {
      ctx.save();
      ctx.globalAlpha = card;
      font(29);
      const value = distanceUnits(leg.route.km, o.miles);
      const width = ctx.measureText(formatUnits(value, o.miles)).width + 55;
      const x = clamp(p.x, width / 2 + 16, w - width / 2 - 16);
      const y = clamp(
        p.y - 131 + 14 * (1 - ease(state.landed / 0.36)),
        118,
        h - 72,
      );
      box(x - width / 2, y, width, 58, 18);
      ctx.fillStyle = "#ffcc72";
      ctx.fillText(formatUnits(value * state.count, o.miles), x, y + 29);
      ctx.restore();
    }
  }
  if (!orbit && intensity > 0 && highlight) {
    ctx.save();
    ctx.globalAlpha = intensity;
    font(22);
    const name = country(highlight),
      width = Math.min(ctx.measureText(name).width, 420) + 90;
    const x = (w - width) / 2,
      y = 32 - 8 * (1 - intensity);
    box(x, y, width, 52, 26);
    flag(highlight, x + 17, y + 13, 35);
    ctx.fillStyle = ink;
    ctx.fillText(name, w / 2 + 21, y + 26, 420);
    ctx.restore();
  }
  if (!orbit && overview > 3) {
    const show = ease((overview - 3) / 0.72),
      wide = w / h >= 1.45,
      tall = w / h < 0.7,
      roomy = wide || tall;
    const width = wide ? 425 : 608,
      height = roomy ? 318 : 196;
    const x = wide ? w * 0.793 - width / 2 : (w - width) / 2;
    const y =
      (wide ? (h - height) / 2 : h - height - (tall ? 86 : 20)) +
      24 * (1 - show);
    ctx.save();
    ctx.globalAlpha = show;
    box(x, y, width, height, 28);
    ctx.translate(x + width / 2, y);
    const total = film.total(o.miles);
    const count = ease((overview - 3.52) / 1.86);
    font(roomy ? 54 : 42);
    ctx.fillStyle = "#ffca70";
    ctx.fillText(
      formatUnits(total * count, o.miles),
      0,
      roomy ? 59 : 36,
      width - 32,
    );
    const names = film.countries;
    const columns = Math.max(
      1,
      Math.min(
        names.length,
        Math.max(
          wide ? 7 : 12,
          Math.ceil(Math.sqrt(names.length * (wide ? 3 : 7))),
        ),
      ),
    );
    const rows = Math.max(1, Math.ceil(names.length / columns));
    const size = Math.min(
      roomy ? 54 : 40,
      (width - 44) / columns,
      (roomy ? 105 : 50) / rows,
    );
    names.forEach((cc, i) => {
      const row = Math.floor(i / columns),
        n = Math.min(columns, names.length - row * columns);
      flag(
        cc,
        ((i % columns) - n / 2 + 0.065) * size,
        (roomy ? 182 : 106) + (row - rows / 2 + 0.12) * size * 0.85,
        size * 0.87,
      );
    });
    ctx.fillStyle = ink;
    font(roomy ? 25 : 20);
    ctx.fillText(
      names.length + (names.length === 1 ? " country" : " countries"),
      0,
      roomy ? 117 : 73,
    );
    ctx.fillStyle = "#daebf9";
    font(tall ? 25 : wide ? 21 : 20, 700);
    ctx.fillRect(-width * 0.39, height - 66, width * 0.78, 0.7);
    ctx.fillText(
      film.legs.length +
        (film.legs.length === 1 ? " leg" : " legs") +
        "     ·     " +
        film.destinations.length +
        (film.destinations.length === 1 ? " destination" : " destinations"),
      0,
      height - 32,
    );
    ctx.restore();
  }
  ctx.restore();
  return occupied;
}
