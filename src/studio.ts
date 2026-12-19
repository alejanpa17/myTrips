import * as T from "three";
import { Vector3 as V } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import {
  unit,
  geo,
  clamp,
  attitude,
  mix,
  ease,
  rad,
  type Film,
} from "./timeline";
import { earth, quad, sky, post, Relief } from "./earth";
import { loadAtlas } from "./atlas";
import { defaults, type Options, type Sources } from "./config";
import { bends, cameraSpline, flightRadius } from "./travel";
import { vehicles } from "./vehicles";
import { prepareTerrain, type Provider } from "./terrain";

type City = { name: string; lat: number; lon: number };
export async function createStudio(canvas: HTMLCanvasElement) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const loader = new T.TextureLoader();
  const models = new Map<string, T.Group>();
  const gltf = new GLTFLoader();
  async function loadModel(mode: string) {
    if (!models.has(mode))
      models.set(mode, (await gltf.loadAsync("./" + mode + ".glb")).scene);
  }
  const [world, depth, dem, atlas] = await Promise.all([
    loader.loadAsync("./earth.jpg"),
    loader.loadAsync("./depth.jpg"),
    fetch("./heights.bin").then((r) => r.arrayBuffer()),
    loadAtlas(),
    loadModel("plane"),
    document.fonts.load('800 32px "Manrope Variable"'),
  ]);
  const base = new Relief(new Uint16Array(dem));
  let relief: Provider = base;
  const map = earth(world, depth, atlas);
  const terrain = new T.Scene(),
    scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.001, 8);
  const sun = new T.DirectionalLight(0xfff6df, 2.4);
  scene.add(sun, new T.HemisphereLight(0xfafcff, 0xe1ecff, 1.8));
  const back = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      vertexShader: quad,
      fragmentShader: sky,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        eye: { value: camera.position },
        span: { value: new T.Vector2() },
        basis: { value: new T.Matrix3() },
      },
    }),
  );
  back.frustumCulled = false;
  back.renderOrder = -10;
  terrain.add(back, map.object);
  const target = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1),
  });
  const effects = {
    texel: { value: new T.Vector2() },
    ao: { value: 0 },
    frame: { value: target.texture },
    depth: { value: target.depthTexture },
    direction: { value: new T.Vector2() },
    focus: { value: 0 },
    tilt: { value: 0 },
    blur: { value: 0 },
    vignette: { value: 0 },
    bloom: { value: 0 },
  };
  const composite = new T.Mesh(
    back.geometry,
    new T.ShaderMaterial({
      vertexShader: quad,
      fragmentShader: post,
      uniforms: effects,
      depthFunc: T.AlwaysDepth,
    }),
  );
  composite.frustumCulled = false;
  composite.renderOrder = -5;
  scene.add(composite);
  const ink = document.createElement("canvas"),
    ctx = ink.getContext("2d")!;
  const overlay = new T.CanvasTexture(ink);
  overlay.generateMipmaps = false;
  overlay.minFilter = T.LinearFilter;
  const hud = new T.Mesh(
    back.geometry,
    new T.ShaderMaterial({
      vertexShader: quad,
      fragmentShader:
        "uniform sampler2D ink; varying vec2 uv0; void main(){gl_FragColor=texture2D(ink,uv0);}",
      uniforms: { ink: { value: overlay } },
      transparent: true,
      depthTest: false,
      depthWrite: false,
    }),
  );
  hud.frustumCulled = false;
  hud.renderOrder = 100;
  scene.add(hud);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(),
    new T.ShaderMaterial({
      vertexShader:
        "varying vec2 p; void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec2 p;uniform float strength;void main(){gl_FragColor=vec4(.02,.03,.05,exp(-dot(p,p)*16.)*strength);}",
      uniforms: { strength: { value: 1 } },
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.renderOrder = -1;
  scene.add(shadow);
  let model: T.Group | undefined,
    quality = false;
  function resize(w: number, h: number, high = false) {
    quality = high;
    if (ink.width === w && ink.height === h && canvas.width === w) return;
    renderer.setSize(w, h, false);
    target.setSize(w, h);
    effects.texel.value.set(1 / w, 1 / h);
    ink.width = w;
    ink.height = h;
    overlay.dispose();
    camera.aspect = w / h;
  }
  let lineIndex = 0;
  const lines: Line2[] = [];
  function line(
    points: V[],
    color: string,
    width: number,
    opacity: number,
    dashed = false,
  ) {
    if (points.length < 2) return;
    let l = lines[lineIndex];
    if (!l) {
      l = new Line2(
        new LineGeometry(),
        new LineMaterial({ transparent: true, depthWrite: false }),
      );
      l.frustumCulled = false;
      scene.add(l);
      lines.push(l);
    }
    l.visible = true;
    l.renderOrder = lineIndex++ * 0.001;
    const m = l.material;
    m.color.set(color);
    m.linewidth = width;
    m.opacity = opacity;
    if (m.dashed !== dashed) {
      m.dashed = dashed;
      m.needsUpdate = true;
    }
    const n = points.length - 1;
    if (l.geometry.instanceCount !== n) {
      l.geometry.dispose();
      l.geometry = new LineGeometry().setPositions(
        points.flatMap((p) => p.toArray()),
      );
    } else {
      const a = l.geometry.getAttribute("instanceStart"),
        b = l.geometry.getAttribute("instanceEnd");
      for (let j = 0; j < n; j++) {
        const p = points[j],
          q = points[j + 1];
        a.setXYZ(j, p.x, p.y, p.z);
        b.setXYZ(j, q.x, q.y, q.z);
      }
      a.needsUpdate = b.needsUpdate = true;
    }
    if (dashed) {
      l.computeLineDistances();
      m.dashSize = m.gapSize = camera.near * 0.235;
    }
  }
  let previousKey = "",
    imagery = "";
  async function prepare(
    film: Film,
    s: Sources,
    signal: AbortSignal,
    progress: (n: number) => void,
  ) {
    const errors = [];
    await Promise.all(
      [...new Set(film.legs.map((l) => l.b.mode))].map(loadModel),
    );
    const imageURL = s.imagery.replace("{key}", encodeURIComponent(s.key));
    if (imagery !== imageURL) {
      try {
        const next = s.imagery ? await loader.loadAsync(imageURL) : world;
        signal.throwIfAborted();
        next.wrapS = T.RepeatWrapping;
        next.anisotropy = 8;
        if (map.uniforms.world.value !== world)
          map.uniforms.world.value.dispose();
        map.uniforms.world.value = next;
        imagery = imageURL;
      } catch {
        signal.throwIfAborted();
        map.uniforms.world.value = world;
        imagery = "";
        errors.push("Imagery unavailable. Using the bundled Earth.");
      }
    }
    const key = JSON.stringify([s.detail, s.dem, s.key, film.stops]);
    if (key !== previousKey) {
      previousKey = "";
      try {
        const { result, failed } = await prepareTerrain(
          film,
          s,
          base,
          signal,
          progress,
        );
        signal.throwIfAborted();
        relief = result.tiles.size ? result : base;
        if (failed)
          errors.push("Some terrain unavailable. Using global relief in gaps.");
        else previousKey = key;
      } catch (e) {
        signal.throwIfAborted();
        relief = base;
        errors.push("Terrain unavailable. Using global relief.");
      }
    }
    return errors;
  }
  const cameraPaths = new WeakMap<Film["legs"][number], T.CatmullRomCurve3>();
  const turns = new WeakMap<Film["legs"][number], Map<number, number[]>>();
  function draw(
    film: Film,
    time: number,
    o: Options = defaults,
    cities: City[] = [],
    orbit?: { lat: number; lon: number; distance: number },
  ) {
    const { leg, normal, i, progress, u } = film.frame(time);
    const { width: w, height: h } = ink,
      short = Math.min(w, h);
    const spec = vehicles[leg?.b.mode ?? "plane"],
      theme = o.theme;
    const surface = (p: V) =>
      p.clone().multiplyScalar(1 + relief.sample(geo(p)) * theme.relief);
    const height = clamp(
      ((leg?.route.km ?? 6000) / 3900) * spec.camera,
      0.004,
      leg?.air ? 2.3 : 0.032,
    );
    const fly = ease(u / 0.39) * ease((1 - u) / 0.39);
    const open = i === 0 ? 1 - ease(u / 0.28) : 0,
      close = i === film.legs.length - 1 ? ease((u - 0.71) / 0.29) : 0;
    const stopHeight = (index: number) =>
      Math.min(
        0.33,
        ...film.legs
          .slice(Math.max(0, index - 1), index + 1)
          .map((l) => clamp(l.route.km / 8500, 0.004, l.air ? 0.33 : 0.018)),
      );
    const rise = Math.exp(
      mix(Math.log(stopHeight(i + (u > 0.5 ? 1 : 0))), Math.log(height), fly),
    );
    const distance =
      orbit?.distance ??
      (leg
        ? Math.exp(mix(Math.log(rise), Math.log(1.55), Math.max(open, close))) /
          Math.min(1, camera.aspect ** 0.72) /
          o.zoom
        : 1.55);
    const arcSize =
      Math.min(0.13, (leg?.route.km ?? 0) / 35000, distance * 0.15) *
      o.altitude *
      (leg?.b.mode === "helicopter" ? 0.35 : 1);
    const origin = leg ? surface(leg.route.at(0)).length() : 1;
    const destination = leg ? surface(leg.route.at(1)).length() : 1;
    function along(t: number) {
      const p = leg.route.at(t);
      const ground = surface(p).length();
      const radius = leg.air
        ? Math.max(ground, flightRadius(origin, destination, t, arcSize))
        : ground + distance * 0.00065;
      return p.multiplyScalar(radius);
    }
    const vehicle = leg ? along(progress) : normal;
    const center = orbit ? unit(orbit) : normal.clone();
    if (!orbit)
      center.applyAxisAngle(new V(0, 1, 0), o.rotation * rad * (close - open));
    let east = new V().crossVectors(new V(0, 1, 0), center).normalize();
    if (!orbit && leg?.air) {
      // Transport east along the geodesic, then blend out the accumulated roll at arrival.
      const a = unit(leg.a),
        b = unit(leg.b),
        axis = leg.route.segments[0].axis;
      const start = new V().crossVectors(new V(0, 1, 0), a).normalize();
      const end = start.clone().applyAxisAngle(axis, leg.route.km / 6371);
      const target = new V().crossVectors(new V(0, 1, 0), b).normalize();
      const turn = Math.atan2(
        end.clone().cross(target).dot(b),
        target.dot(end),
      );
      east = start
        .applyAxisAngle(axis, (progress * leg.route.km) / 6371)
        .applyAxisAngle(normal, turn * ease(progress))
        .applyAxisAngle(new V(0, 1, 0), o.rotation * rad * (close - open));
    }
    const up = center.clone().cross(east);
    const pitch = orbit
      ? 0
      : clamp(
          (mix(0.57, leg?.air ? 0.625 : 0.88, fly) +
            open * 0.14 -
            close * 0.1) *
            o.pitch,
          0,
          1.16,
        );
    const offset = center
      .clone()
      .multiplyScalar(Math.cos(pitch))
      .addScaledVector(up, -Math.sin(pitch));
    const focus = surface(center);
    if (leg && !orbit) {
      if (!cameraPaths.has(leg)) cameraPaths.set(leg, cameraSpline(leg));
      const path = cameraPaths.get(leg)!;
      const look = clamp(
        (distance * 0.025 * 6371) / Math.max(0.1, leg.route.km),
        0,
        0.025,
      );
      const aim = path
        .getPoint(clamp(progress + look * Math.sin(progress * Math.PI)))
        .normalize();
      const lead = aim.sub(normal).clampLength(0, distance * 0.032);
      if (leg.air) focus.setLength(mix(origin, destination, progress));
      focus.addScaledVector(lead, fly);
    }
    camera.position.copy(focus).addScaledVector(offset, distance);
    camera.up.copy(up).applyAxisAngle(offset, orbit ? 0 : -0.13 * fly);
    camera.near = distance * 0.04;
    camera.far = distance + 3;
    camera.lookAt(focus);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    const span = 2 * Math.tan((camera.fov * rad) / 2);
    back.material.uniforms.span.value.set(span * camera.aspect, span);
    back.material.uniforms.basis.value.setFromMatrix4(camera.matrixWorld);
    sun.position
      .copy(center)
      .addScaledVector(up, Math.cos(theme.sun * rad))
      .addScaledVector(east, Math.sin(theme.sun * rad))
      .normalize();
    map.uniforms.lightDir.value.copy(sun.position);
    map.update(
      o,
      film.stops.slice(0, i + 1 + Number(progress >= 1)).map((s) => s.cc),
      time,
      center,
      east,
      up,
      distance,
      relief,
      quality,
    );
    for (const k of [
      "focus",
      "tilt",
      "blur",
      "bloom",
      "vignette",
      "ao",
    ] as const)
      effects[k].value = theme[k];
    const scale = (span * vehicle.distanceTo(camera.position) * short) / h;
    if (model) scene.remove(model);
    model = leg && !orbit ? models.get(leg.b.mode) : undefined;
    shadow.visible = !!model;
    if (model) {
      scene.add(model);
      const delta = clamp(
        (distance * 0.004 * 6371) / Math.max(0.01, leg.route.km),
        0.0004,
        0.04,
      );
      const here = along(progress);
      const before = here.clone().sub(along(clamp(progress - delta)));
      const after = along(clamp(progress + delta)).sub(here);
      const bank = spec.bank * Math.sin(progress * Math.PI * 2);
      model.quaternion
        .copy(attitude(before.lengthSq() ? before : after, normal, bank))
        .slerp(attitude(after.lengthSq() ? after : before, normal, bank), 0.5);
      // Use both halves of a stop to turn onto the next leg. At the join, either
      // adjacent frame computes the same midpoint quaternion, even for round trips.
      const joining = u < 0.09 ? i - 1 : u > 0.91 ? i : -1;
      let transition = 1;
      if (joining >= 0 && joining + 1 < film.legs.length) {
        const incoming = film.legs[joining],
          outgoing = film.legs[joining + 1];
        const phase = i === joining ? (u - 0.91) / 0.18 : 0.5 + u / 0.18;
        if (incoming.b.mode === outgoing.b.mode) {
          const d0 = normal
            .clone()
            .sub(incoming.route.at(0.9998))
            .projectOnPlane(normal);
          const d1 = outgoing.route
            .at(0.0002)
            .sub(normal)
            .projectOnPlane(normal);
          const turn = attitude(d0, normal).slerp(
            attitude(d1, normal),
            ease(phase),
          );
          model.quaternion.slerp(turn, ease(Math.min(phase, 1 - phase) * 5));
        } else transition = ease(Math.abs(phase - 0.5) * 2);
      }
      const size = spec.length * scale * o.scale * transition;
      model.position
        .copy(vehicle)
        .addScaledVector(normal, leg.air ? size * 0.065 : size * 0.003);
      model.scale.setScalar(size);
      const phase = progress * leg.seconds * o.pace * 2 * Math.PI;
      model.traverse((obj) => {
        if (obj instanceof T.Mesh && obj.material.name === "paint")
          obj.material.color.set(o.paint);
        if (obj.name === "rotor")
          obj.quaternion.setFromAxisAngle(new V(0, 1, 0), time * 29);
        if (obj.name.startsWith("wheel"))
          obj.quaternion.setFromAxisAngle(new V(0, 0, 1), -phase * 1.6);
        const swing = Math.cos(phase) - 1;
        if (obj.name.startsWith("leg"))
          obj.quaternion.setFromAxisAngle(
            new V(0, 0, 1),
            (obj.name === "legA" ? 1 : -1) * swing * 0.4,
          );
        if (obj.name.startsWith("arm"))
          obj.quaternion.setFromAxisAngle(
            new V(0, 0, 1),
            (obj.name === "armA" ? -1 : 1) * swing * 0.58,
          );
      });
      shadow.position
        .copy(surface(normal))
        .addScaledVector(normal, distance * 0.002)
        .addScaledVector(
          east,
          leg.air ? arcSize * 0.31 * Math.sin(progress * Math.PI) : 0,
        );
      shadow.quaternion
        .copy(model.quaternion)
        .multiply(
          new T.Quaternion().setFromAxisAngle(new V(1, 0, 0), -Math.PI / 2),
        );
      shadow.scale.set(size * 1.35, size * (leg.air ? 1.1 : 0.7), 1);
      shadow.material.uniforms.strength.value =
        spec.shadow * (leg.air ? 0.6 : 1);
      const dir = after.clone().add(before).normalize();
      effects.direction.value.set(dir.dot(east), dir.dot(up));
    }
    lineIndex = 0;
    if (leg) {
      let corners: number[] = [];
      if (!leg.air && leg.route.segments.length > 1) {
        const bucket = Math.round(Math.log2(distance / short));
        if (!turns.has(leg)) turns.set(leg, new Map());
        const lod = turns.get(leg)!;
        if (!lod.has(bucket)) lod.set(bucket, bends(leg, 2 ** bucket * 0.35));
        corners = lod.get(bucket)!;
      }
      const points = (a: number, b: number, count: number) => {
        const samples = Array.from({ length: count + 1 }, (_, k) =>
          mix(a, b, k / count),
        );
        if (corners.length)
          samples.push(...corners.filter((t) => t > a && t < b));
        return samples.sort((x, y) => x - y).map(along);
      };
      // Keep completed legs in the same scene as the active subject.
      if (i > 0 || orbit) {
        const history: V[] = [];
        for (const previous of film.legs.slice(
          0,
          orbit ? film.legs.length : i,
        )) {
          const count = clamp(Math.round(previous.route.km / 70), 24, 288);
          for (let k = 0; k <= count; k++) {
            const t = k / count,
              n = previous.route.at(t);
            history.push(
              surface(n).addScaledVector(
                n,
                previous.air
                  ? Math.sin(Math.PI * t) *
                      Math.min(0.13, previous.route.km / 35000) *
                      o.altitude
                  : distance * 0.00065,
              ),
            );
          }
        }
        line(history, theme.route, short * 0.004, 0.68);
      }
      const resolution = leg.air
        ? 144
        : clamp(leg.route.segments.length * 3, 256, quality ? 8192 : 4096);
      const pts = points(0, progress, resolution);
      if (!orbit && progress > 0) {
        if (theme.bloom)
          line(pts, theme.route, short * 0.021, theme.bloom * 0.52);
        line(pts, "#542308", short * 0.011, 0.48);
        line(pts, theme.route, short * 0.0075, 1);
        line(pts, "#ffe9ac", short * 0.002, 0.76);
      }
      if (!orbit && progress < 1)
        line(
          points(progress, 1, resolution),
          "#ffffff",
          short * 0.004,
          0.9,
          true,
        );
      if (o.contrails && leg.air && progress > 0.03 && !orbit) {
        const tail = points(Math.max(0, progress - 0.12), progress, 26);
        const side = leg.route.segments[0].axis;
        for (const sign of [-1, 1])
          line(
            tail.map((p) =>
              p.clone().addScaledVector(side, scale * sign * 0.026),
            ),
            "#ffffff",
            short * 0.0025,
            0.54,
          );
      }
    }
    for (let j = lineIndex; j < lines.length; j++) lines[j].visible = false;
    ctx.clearRect(0, 0, w, h);
    const m = short / 720;
    if (theme.lights) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const city of cities.slice(0, 9000)) {
        const p = unit(city);
        if (p.dot(camera.position) <= 1) continue;
        const q = surface(p).project(camera);
        if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1) continue;
        const x = ((q.x + 1) * w) / 2,
          y = ((1 - q.y) * h) / 2;
        const radius = m * clamp(2 + 1 / distance, 2, 12);
        const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
        glow.addColorStop(0, "#ffecb3");
        glow.addColorStop(0.26, "#ffb74c77");
        glow.addColorStop(1, "#ffb74c00");
        ctx.globalAlpha = theme.lights;
        ctx.fillStyle = glow;
        ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
      }
      ctx.restore();
    }
    const occupied: number[][] = [];
    const subject = model?.position.clone().project(camera);
    function label(stop: City, pin: boolean, nation = false) {
      const n = unit(stop);
      if (n.dot(camera.position) <= surface(n).length()) return;
      const q = surface(n).project(camera);
      const x = ((q.x + 1) * w) / 2,
        y = ((1 - q.y) * h) / 2;
      if (x < 0 || x > w || y < 0 || y > h) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(m, m);
      ctx.shadowBlur = 7 * m;
      ctx.shadowColor = "#081424aa";
      const fade = ease(Math.min(x, w - x, y, h - y) / (25 * m));
      if (pin) {
        ctx.globalAlpha =
          fade *
          (subject
            ? ease(
                (Math.hypot((q.x - subject.x) * w, (q.y - subject.y) * h) /
                  short -
                  0.042) /
                  0.13,
              )
            : 1);
        ctx.fillStyle = theme.route;
        ctx.strokeStyle = "white";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        ctx.shadowColor = "transparent";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, 2 * Math.PI);
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "#ffffffaa";
        ctx.stroke();
      }
      ctx.font =
        (pin ? "800 30px" : nation ? "700 16px" : "600 15px") +
        ' "Manrope Variable",Arial';
      ctx.textAlign = "center";
      ctx.fillStyle = theme.labels;
      const name = nation ? stop.name.toUpperCase() : stop.name;
      const above = pin ? 1 - ease(((h - y) / m - 68) / 35) : 0;
      const y0 = pin ? (above > 0.5 ? -31 : 57) : 0;
      const width = Math.min(300, ctx.measureText(name).width);
      const xx = clamp(x, (width / 2 + 6) * m, w - (width / 2 + 6) * m);
      if (
        !occupied.some(
          ([a, b, c]) =>
            Math.abs(a - xx) < ((c + width + 12) * m) / 2 &&
            Math.abs(b - y - y0 * m) < 34 * m,
        )
      ) {
        occupied.push([xx, y + y0 * m, width]);
        ctx.shadowOffsetY = 2 * m;
        ctx.shadowColor = theme.style === 4 ? "#ffffff" : "#091628";
        const paint = (offset: number, strength: number) => {
          if (!strength) return;
          ctx.globalAlpha = fade * strength;
          ctx.fillText(name, (xx - x) / m, offset, 300);
          if (pin) ctx.fillText(name, (xx - x) / m, offset, 300);
        };
        if (pin) {
          paint(-31, above);
          paint(57, 1 - above);
        } else paint(0, 0.78);
      }
      ctx.restore();
    }
    // Resolve collisions in favor of the stop we're approaching.
    const pins =
      leg && !orbit
        ? progress > 0.5
          ? [leg.b, leg.a]
          : [leg.a, leg.b]
        : film.stops;
    for (const s of pins) label(s, true);
    if (o.nations)
      for (const s of atlas.nations)
        if (s.rank <= 3 || distance < 0.75) label(s, false, true);
    if (o.cities)
      for (const s of cities.slice(0, distance > 0.5 ? 65 : 1200))
        label(s, false);
    overlay.needsUpdate = true;
    renderer.setRenderTarget(target);
    renderer.render(terrain, camera);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  }
  function pick(x: number, y: number) {
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - 2 * y), camera);
    const p = ray.intersectObject(map.object)[0]?.point;
    return p && geo(p.normalize());
  }
  return {
    draw,
    resize,
    prepare,
    pick,
    renderer,
    nations: atlas.nations,
    locate: map.locate,
  };
}
export type Studio = Awaited<ReturnType<typeof createStudio>>;
