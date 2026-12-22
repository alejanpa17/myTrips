import {
  clamp,
  ease,
  unit,
  distanceUnits,
  formatUnits,
  type Film,
  type Stop,
} from "./timeline";
import codes from "./flags.json";
import { country } from "./places";
import type { Options } from "./config";
import type { MarkOverlay } from "./overlay";
import type { PerspectiveCamera, Vector3 } from "three";

export function drawFlag(
  ctx: CanvasRenderingContext2D,
  atlas: ImageBitmap,
  cc: string,
  x: number,
  y: number,
  size: number,
) {
  const index = codes.indexOf(cc.toUpperCase());
  if (index < 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size * 0.75, size * 0.11);
  ctx.clip();
  ctx.drawImage(
    atlas,
    (index % 16) * 100 + 2,
    Math.floor(index / 16) * 76 + 2,
    96,
    72,
    x,
    y,
    size,
    size * 0.75,
  );
  ctx.restore();
}

type Bounds = [x: number, y: number, width: number, height: number];
// Use design pixels, independent of both device size and export resolution.
export function aboveDot(
  x: number,
  y: number,
  width: number,
  height: number,
  blocked: Bounds[],
  screenWidth: number,
  gap = 15,
) {
  if (x - width / 2 < 5 || x + width / 2 > screenWidth - 5) return;
  let cy = y - gap - height / 2;
  for (const [bx, by, bw, bh] of [...blocked].sort(
    (a, b) => b[1] + b[3] / 2 - a[1] - a[3] / 2,
  )) {
    if (
      Math.abs(x - bx) < (width + bw) / 2 + 6 &&
      Math.abs(cy - by) < (height + bh) / 2 + 6
    )
      cy = by - (height + bh) / 2 - 7;
  }
  if (cy < height / 2 + 5 || y - cy > height / 2 + 320) return;
  return { x, y: cy };
}

export function distanceText(km: number, count: number, miles: boolean) {
  return "+" + formatUnits(distanceUnits(km, miles) * count, miles);
}

type Theme = Options["theme"];
export function labelPill(
  ctx: CanvasRenderingContext2D,
  atlas: ImageBitmap,
  theme: Theme,
  name: string,
  cc: string,
  size: number,
  maxWidth = 285,
) {
  ctx.font = "800 " + size + 'px "Manrope Variable",Arial';
  const flagSize = size * 1.04;
  const lead = cc ? flagSize + size * 0.36 : 0;
  const padding = (theme.labelPadding * size) / 23;
  const width =
    Math.min(ctx.measureText(name).width, maxWidth) + lead + 2 * padding;
  const height = size * 1.16 + 1.14 * padding;
  function paint(x: number, y: number, scale = 1) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.save();
    ctx.globalAlpha *= theme.labelOpacity;
    ctx.fillStyle = theme.labelTint;
    ctx.beginPath();
    ctx.roundRect(
      -width / 2,
      -height / 2,
      width,
      height,
      Math.min(height / 2, (theme.labelRadius * size) / 23),
    );
    ctx.fill();
    ctx.restore();
    const left = padding - width / 2;
    if (cc) drawFlag(ctx, atlas, cc, left, -flagSize * 0.375, flagSize);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = theme.labels;
    ctx.shadowColor = theme.style === 4 ? "#ffffff70" : "#02071690";
    ctx.shadowBlur = 2;
    ctx.fillText(name, left + lead, 0.3, maxWidth);
    ctx.restore();
  }
  return { width, height, paint };
}

export function story(
  ctx: CanvasRenderingContext2D,
  film: Film,
  state: ReturnType<Film["frame"]>,
  o: Options,
  camera: PerspectiveCamera,
  surface: (n: Vector3) => Vector3,
  flags: ImageBitmap,
  orbit: boolean,
  reveal: number,
  mark: MarkOverlay,
) {
  const { leg, finale: overview, distanceAlpha, highlight, intensity } = state;
  const m = Math.min(ctx.canvas.width, ctx.canvas.height) / 720;
  const w = ctx.canvas.width / m,
    h = ctx.canvas.height / m;
  const ink = "#fff",
    gold = o.theme.route;
  const occupied: Bounds[] = [];
  // The collision boxes omit shadows, moving rings and parts of the card.
  // Track the painted bounds separately, including antialiasing at the edges.
  function cover(
    x: number,
    y: number,
    width: number,
    height: number,
    pad = 12,
    stable?: string,
  ) {
    mark(
      (x - width / 2 - pad) * m,
      (y - height / 2 - pad) * m,
      (width + 2 * pad) * m,
      (height + 2 * pad) * m,
      stable,
    );
  }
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
  }
  function flag(cc: string, x: number, y: number, size: number) {
    drawFlag(ctx, flags, cc, x, y, size);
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
  const ending = orbit ? 1 : ease((overview - 1.6) / 1.4);
  const size = Math.max(56, 78 * o.scale);
  // Reserve room while the vehicle is near its dot. Ease the clearance
  // through the gap so labels do not jump when the next model materializes.
  const incoming =
    leg && state.phase !== "overview"
      ? ease((state.elapsed - (leg.takeoff - leg.start) + 0.16) / 0.22)
      : 0;
  const clearance = !orbit ? size * Math.max(incoming, state.shrink) : 0;
  if (clearance) occupied.push([w / 2, h / 2, clearance * 2, clearance * 2]);
  if (!orbit && highlight && intensity > 0 && ending < 1) {
    ctx.save();
    ctx.globalAlpha = intensity * (1 - ending);
    const label = labelPill(
      ctx,
      flags,
      o.theme,
      country(highlight),
      highlight,
      22,
      420,
    );
    const y = 52 - 8 * (1 - intensity);
    label.paint(w / 2, y);
    cover(w / 2, y, label.width, label.height);
    occupied.push([w / 2, y, label.width, label.height]);
    ctx.restore();
  }
  if (!orbit && distanceAlpha > 0 && state.arrival) {
    const p = project(state.arrival.b);
    if (p) {
      ctx.save();
      font(29);
      const text = distanceText(state.arrival.route.km, state.count, o.miles);
      const width = ctx.measureText(text).width;
      const rise = 12 * (1 - ease(state.landed / 0.36));
      // The incoming model leaves the landing dot during its fade. Keep the
      // text attached, shifting down only if the model crosses its bounds.
      const nearVehicle =
        (1 - ease((Math.abs(p.x - w / 2) - clearance - width / 2) / 40)) *
        (1 - ease((Math.abs(p.y + 40 - h / 2) - clearance - 20) / 42));
      const base = p.y + 39 + rise;
      const y =
        base +
        Math.max(0, h / 2 + clearance + 20 - base) * nearVehicle * incoming;
      const edge = Math.min(p.x - width / 2, w - p.x - width / 2, h - y - 13);
      ctx.globalAlpha = distanceAlpha * ease(edge / 26);
      ctx.shadowColor = o.theme.style === 4 ? "#ffffffcc" : "#041126df";
      ctx.shadowOffsetY = 2 * m;
      ctx.shadowBlur = 5 * m;
      ctx.fillStyle = o.theme.labels;
      ctx.fillText(text, p.x, y);
      cover(p.x, y, width, 34, 18);
      if (edge > 0) occupied.push([p.x, y, width, 34]);
      ctx.restore();
    }
  }
  const wide = w / h >= 1.45,
    tall = w / h < 0.7,
    roomy = wide || tall;
  const title = o.overviewTitle.trim();
  const titleHeight = title ? (roomy ? 50 : 36) : 0;
  const summaryWidth = wide ? 425 : 608,
    summaryHeight = (roomy ? 318 : 196) + titleHeight;
  if (!orbit && ending > 0)
    occupied.push([
      wide ? w * 0.793 : w / 2,
      wide ? h / 2 : h - (tall ? 86 : 20) - summaryHeight / 2,
      summaryWidth,
      summaryHeight,
    ]);
  const markers = orbit
    ? film.destinations
    : [...state.active, ...state.visited];
  const labels = [];
  for (const s of markers) {
    const p = project(s);
    if (!p) continue;
    const { x, y } = p;
    const arrival = leg && s === leg.b && s !== leg.a;
    const active = state.active.includes(s);
    const landed = !orbit && s === state.arrival?.b;
    const departing = !orbit && leg && s === leg.a;
    const appear =
      (arrival && !orbit ? reveal : 1) *
      ease(Math.min(x, w - x, y, h - y) / 30);
    if (!appear) continue;
    const pulse = departing ? state.pulse : 0;
    const radius =
      (active ? 6 - 2 * (landed ? ease(state.landed / 0.5) : ending) : 4) +
      (landed ? 9 * state.burst : 0) +
      pulse * 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(appear, appear);
    if (landed && state.ring > 0) {
      ctx.globalAlpha = appear * state.ring;
      circle(
        7 + 39 * (1 - (1 - state.landed / 0.5) ** 3),
        "transparent",
        gold,
        3.8,
      );
    }
    ctx.globalAlpha = appear;
    ctx.shadowColor = "#051326a6";
    ctx.shadowBlur = 5 * m;
    ctx.shadowOffsetY = 2 * m;
    circle(radius, gold, ink, 1.7);
    const extent = landed && state.ring > 0 ? 50 : radius + 16;
    cover(x, y, 2 * extent, 2 * extent, 0);
    ctx.restore();
    const alpha = appear * (active || orbit ? 1 : ending);
    if (alpha > 0) labels.push({ s, x, y, alpha, appear, radius });
  }
  // Draw labels last so another dot can never paint over a name.
  for (const { s, x, y, alpha, appear, radius } of labels) {
    const pill = labelPill(ctx, flags, o.theme, s.name, s.cc, 23 - 5 * ending);
    const location = aboveDot(
      x,
      y,
      pill.width,
      pill.height,
      occupied,
      w,
      radius + 10,
    );
    if (!location) continue;
    const edge = Math.min(
      x - pill.width / 2,
      w - x - pill.width / 2,
      location.y - pill.height / 2,
    );
    ctx.save();
    ctx.globalAlpha = alpha * ease((edge - 5) / 20);
    pill.paint(x, location.y, 0.85 + 0.15 * appear);
    cover(x, location.y, pill.width, pill.height);
    ctx.restore();
    occupied.push([x, location.y, pill.width, pill.height]);
  }
  if (!orbit && overview > 3) {
    const show = ease((overview - 3) / 0.72);
    const width = summaryWidth,
      height = summaryHeight;
    const x = wide ? w * 0.793 - width / 2 : (w - width) / 2;
    const y =
      (wide ? (h - height) / 2 : h - height - (tall ? 86 : 20)) +
      24 * (1 - show);
    ctx.save();
    ctx.globalAlpha = show;
    box(x, y, width, height, 28);
    // Once the card has settled only its counter animates. Keep checking
    // the counter and any tiles crossed by markers behind the card.
    const card =
      show === 1
        ? JSON.stringify([
            title,
            film.countries,
            film.legs.length,
            film.destinations.length,
          ])
        : undefined;
    cover(x + width / 2, y + height / 2, width, height, 42, card);
    if (card)
      cover(
        x + width / 2,
        y + titleHeight + (roomy ? 59 : 36),
        width,
        roomy ? 80 : 64,
        0,
      );
    ctx.translate(x + width / 2, y);
    if (title) {
      ctx.fillStyle = ink;
      font(roomy ? 31 : 24);
      ctx.fillText(title, 0, roomy ? 43 : 30, width - 48);
      ctx.translate(0, titleHeight);
    }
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
    const bodyHeight = height - titleHeight;
    ctx.fillRect(-width * 0.39, bodyHeight - 66, width * 0.78, 0.7);
    ctx.fillText(
      film.legs.length +
        (film.legs.length === 1 ? " leg" : " legs") +
        "     ·     " +
        film.destinations.length +
        (film.destinations.length === 1 ? " destination" : " destinations"),
      0,
      bodyHeight - 32,
    );
    ctx.restore();
  }
  ctx.restore();
  return occupied.map(([x, y, width, height]) => [x * m, y * m, width, height]);
}
