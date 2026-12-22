import {
  ease,
  unit,
  distanceUnits,
  formatUnits,
  type Film,
  type Stop,
} from "./timeline";
import codes from "@/data/flags.json";
import { country } from "@/search/places";
import type { Options } from "@/state/config";
import type { Overlay } from "@/render/overlay";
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
  overlay: Overlay,
  atlas: ImageBitmap,
  theme: Theme,
  name: string,
  cc: string,
  size: number,
  maxWidth = 285,
  zoom = 1,
) {
  const ctx = overlay.ctx;
  const font = "800 " + size + 'px "Manrope Variable",Arial';
  ctx.font = font;
  const flagSize = size * 1.04;
  const lead = cc ? flagSize + size * 0.36 : 0;
  const padding = (theme.labelPadding * size) / 23;
  const width =
    Math.min(ctx.measureText(name).width, maxWidth) + lead + 2 * padding;
  const height = size * 1.16 + 1.14 * padding;
  function paint(x: number, y: number, opacity: number, scale = 1) {
    const key = JSON.stringify([
      "label",
      name,
      cc,
      size,
      maxWidth,
      theme.labelPadding,
      theme.labelRadius,
      theme.labelOpacity,
      theme.labelTint,
      theme.labels,
      theme.style,
    ]);
    overlay.paint(
      key,
      x,
      y,
      width + 24,
      height + 24,
      opacity,
      (ctx) => {
        ctx.font = font;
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
      },
      zoom * scale,
    );
  }
  return { width: width * zoom, height: height * zoom, paint };
}
type Frame = ReturnType<Film["frame"]>;
function font(size: number, weight = 800) {
  return weight + " " + size + 'px "Manrope Variable",Arial';
}
// A changing distance reuses the same digits. Measure each prefix so
// kerning and proportional widths keep the complete string centered.
function counter(
  overlay: Overlay,
  text: string,
  x: number,
  y: number,
  alpha: number,
  size: number,
  color: string,
  maxWidth = Infinity,
  shadow = "",
) {
  if (alpha <= 0) return;
  const { ctx, scale: m } = overlay;
  const face = font(size);
  ctx.font = face;
  const width = ctx.measureText(text).width;
  const scale = Math.min(1, maxWidth / width);
  const parts = overlay.reference ? [text] : [...text];
  let prefix = "";
  for (const part of parts) {
    prefix += part;
    if (part === " ") continue;
    const advance = ctx.measureText(part).width;
    const center = ctx.measureText(prefix).width - (width + advance) / 2;
    const pad = shadow ? 20 : 8;
    overlay.paint(
      JSON.stringify(["counter", part, face, color, shadow]),
      x + center * scale,
      y,
      advance + pad * 2,
      size * 1.25 + pad * 2,
      alpha,
      (c) => {
        c.font = face;
        c.textAlign = "center";
        c.textBaseline = "middle";
        if (shadow) {
          c.shadowColor = shadow;
          c.shadowOffsetY = 2 * m;
          c.shadowBlur = 5 * m;
        }
        c.fillStyle = color;
        c.fillText(part, 0, 0);
      },
      scale,
      1,
    );
  }
}
function box(
  m: number,
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  r: number,
) {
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

function overviewLayout(w: number, h: number, title: string) {
  const wide = w / h >= 1.45,
    tall = w / h < 0.7,
    roomy = wide || tall;
  const titleHeight = title ? (roomy ? 50 : 36) : 0;
  const width = wide ? 425 : 608,
    height = (roomy ? 318 : 196) + titleHeight;
  return { w, h, title, wide, tall, roomy, titleHeight, width, height };
}

function drawOverview(
  overlay: Overlay,
  flags: ImageBitmap,
  film: Film,
  o: Options,
  overview: number,
  layout: ReturnType<typeof overviewLayout>,
) {
  const { w, h, title, wide, tall, roomy, titleHeight, width, height } = layout;
  const show = ease((overview - 3) / 0.72);
  const x = wide ? w * 0.793 - width / 2 : (w - width) / 2;
  const y =
    (wide ? (h - height) / 2 : h - height - (tall ? 86 : 20)) + 24 * (1 - show);
  const cx = x + width / 2,
    cy = y + height / 2;
  overlay.paint(
    "box:" + width + ":" + height,
    cx,
    cy,
    width + 84,
    height + 84,
    show,
    (ctx) => {
      box(overlay.scale, ctx, -width / 2, -height / 2, width, height, 28);
    },
  );
  const names = film.countries;
  const key = JSON.stringify([
    "stats",
    wide,
    tall,
    title,
    names,
    film.legs.length,
    film.destinations.length,
  ]);
  overlay.paint(key, cx, cy, width + 32, height + 32, show, (ctx) => {
    ctx.translate(0, -height / 2);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (title) {
      ctx.fillStyle = "#fff";
      ctx.font = font(roomy ? 31 : 24);
      ctx.fillText(title, 0, roomy ? 43 : 30, width - 48);
      ctx.translate(0, titleHeight);
    }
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
      drawFlag(
        ctx,
        flags,
        cc,
        ((i % columns) - n / 2 + 0.065) * size,
        (roomy ? 182 : 106) + (row - rows / 2 + 0.12) * size * 0.85,
        size * 0.87,
      );
    });
    ctx.fillStyle = "#fff";
    ctx.font = font(roomy ? 25 : 20);
    ctx.fillText(
      names.length + (names.length === 1 ? " country" : " countries"),
      0,
      roomy ? 117 : 73,
    );
    ctx.fillStyle = "#daebf9";
    ctx.font = font(tall ? 25 : wide ? 21 : 20, 700);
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
  });
  const count = ease((overview - 3.52) / 1.86);
  const text = formatUnits(film.total(o.miles) * count, o.miles);
  counter(
    overlay,
    text,
    cx,
    y + titleHeight + (roomy ? 59 : 36),
    show,
    roomy ? 54 : 42,
    "#ffca70",
    width - 32,
  );
}

export function createStory(
  overlay: Overlay,
  camera: PerspectiveCamera,
  surface: (n: Vector3) => Vector3,
  flags: ImageBitmap,
) {
  let layout: ReturnType<typeof overviewLayout> | undefined;
  function project(s: Stop) {
    const { x: w, y: h } = overlay.screen;
    const n = unit(s),
      p = surface(n);
    if (n.dot(camera.position) <= p.length()) return;
    const q = p.project(camera);
    if (Math.max(Math.abs(q.x), Math.abs(q.y)) > 1) return;
    return { x: ((1 + q.x) * w) / 2, y: ((1 - q.y) * h) / 2 };
  }

  function drawArrival(
    state: Frame,
    o: Options,
    clearance: number,
    incoming: number,
    occupied: Bounds[],
  ) {
    const { distanceAlpha } = state;
    const {
      ctx,
      screen: { x: w, y: h },
    } = overlay;
    if (distanceAlpha > 0 && state.arrival) {
      const p = project(state.arrival.b);
      if (p) {
        ctx.font = font(29);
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
        counter(
          overlay,
          text,
          p.x,
          y,
          distanceAlpha * ease(edge / 26),
          29,
          o.theme.labels,
          Infinity,
          o.theme.style === 4 ? "#ffffffcc" : "#041126df",
        );
        if (edge > 0) occupied.push([p.x, y, width, 34]);
      }
    }
  }

  function drawStops(
    film: Film,
    state: Frame,
    o: Options,
    orbit: boolean,
    reveal: number,
    ending: number,
    occupied: Bounds[],
  ) {
    const { leg } = state;
    const { x: w, y: h } = overlay.screen;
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
      if (landed && state.ring > 0) {
        overlay.marker(
          x,
          y,
          7 + 39 * (1 - (1 - state.landed / 0.5) ** 3),
          appear * state.ring,
          appear,
          true,
        );
      }
      overlay.marker(x, y, radius, appear, appear);
      const alpha = appear * (active || orbit ? 1 : ending);
      if (alpha > 0) labels.push({ s, x, y, alpha, appear, radius });
    }
    // Draw labels last so another dot can never paint over a name.
    for (const { s, x, y, alpha, appear, radius } of labels) {
      const pill = labelPill(
        overlay,
        flags,
        o.theme,
        s.name,
        s.cc,
        23,
        285,
        (23 - 5 * ending) / 23,
      );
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
      pill.paint(
        x,
        location.y,
        alpha * ease((edge - 5) / 20),
        0.85 + 0.15 * appear,
      );
      occupied.push([x, location.y, pill.width, pill.height]);
    }
  }

  return function story(
    film: Film,
    state: Frame,
    o: Options,
    orbit: boolean,
    reveal: number,
  ) {
    const { leg, finale: overview, highlight, intensity } = state;
    const {
      scale: m,
      screen: { x: w, y: h },
    } = overlay;
    const occupied: Bounds[] = [];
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
      const label = labelPill(
        overlay,
        flags,
        o.theme,
        country(highlight),
        highlight,
        22,
        420,
      );
      const y = 52 - 8 * (1 - intensity);
      label.paint(w / 2, y, intensity * (1 - ending));
      occupied.push([w / 2, y, label.width, label.height]);
    }
    if (!orbit) drawArrival(state, o, clearance, incoming, occupied);
    if (!orbit && ending > 0) {
      const title = o.overviewTitle.trim();
      if (!layout || layout.w !== w || layout.h !== h || layout.title !== title)
        layout = overviewLayout(w, h, title);
      const { wide, tall, width, height } = layout;
      occupied.push([
        wide ? w * 0.793 : w / 2,
        wide ? h / 2 : h - (tall ? 86 : 20) - height / 2,
        width,
        height,
      ]);
    }
    drawStops(film, state, o, orbit, reveal, ending, occupied);
    if (!orbit && overview > 3 && layout)
      drawOverview(overlay, flags, film, o, overview, layout);
    // The map layout uses screen coordinates and design-pixel dimensions.
    for (const bounds of occupied) {
      bounds[0] *= m;
      bounds[1] *= m;
    }
    return occupied;
  };
}
