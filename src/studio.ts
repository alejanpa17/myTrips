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
import { framing } from "./camera";
import { bends, flightRadius } from "./travel";
import { story } from "./story";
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
  const flags = new Map<string, HTMLImageElement>();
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
  const sun = new T.DirectionalLight(0xffedcd, 2.65);
  scene.add(sun, new T.HemisphereLight(0xe0f3ff, 0x9eb7e0, 1.92));
  const back = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      vertexShader: quad,
      fragmentShader: sky,
      depthWrite: false,
      depthTest: false,
      uniforms: {
        eye: { value: camera.position },
        shift: { value: new T.Vector2() },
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
  let model: T.Group | undefined;
  function resize(w: number, h: number) {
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
    farSide = false,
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
    m.depthFunc = farSide ? T.GreaterDepth : T.LessEqualDepth;
    m.toneMapped = false;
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
    await Promise.all(
      film.countries.map(async (cc) => {
        if (flags.has(cc) || !/^[A-Z]{2}$/.test(cc)) return;
        const flag = new Image();
        flag.src = "./flags/" + cc.toLowerCase() + ".svg";
        try {
          await flag.decode();
          flags.set(cc, flag);
        } catch {
          /* Display its ISO code if flag art is unavailable. */
        }
      }),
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
  const turns = new WeakMap<Film["legs"][number], Map<number, number[]>>();
  function draw(
    film: Film,
    time: number,
    o: Options = defaults,
    cities: City[] = [],
    orbit?: { lat: number; lon: number; distance: number },
  ) {
    const state = film.frame(time);
    const { leg, normal, i, progress, overview } = state;
    const { width: w, height: h } = ink,
      short = Math.min(w, h);
    const spec = vehicles[leg?.b.mode ?? "plane"],
      theme = o.theme;
    const surface = (p: V) =>
      p.clone().multiplyScalar(1 + relief.sample(geo(p)) * theme.relief);
    const view = framing(
      film,
      time,
      camera.aspect,
      o.zoom,
      o.pitch,
      o.rotation,
    );
    const distance = orbit?.distance ?? view.distance;
    const { fly } = view;
    const arcSize =
      Math.min(0.13, (leg?.route.km ?? 0) / 35000) *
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
    const center = orbit ? unit(orbit) : view.center;
    const east = orbit
      ? new V().crossVectors(new V(0, 1, 0), center).normalize()
      : view.east;
    const up = center.clone().cross(east);
    const pitch = orbit ? 0 : view.pitch;
    const offset = center
      .clone()
      .multiplyScalar(Math.cos(pitch))
      .addScaledVector(up, -Math.sin(pitch));
    const focus = surface(center);
    const shiftX = orbit ? 0 : view.shiftX,
      shiftY = orbit ? 0 : view.shiftY;
    camera.setViewOffset(w, h, w * shiftX, h * shiftY, w, h);
    back.material.uniforms.shift.value.set(shiftX, -shiftY);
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
      overview > 0 ? film.countries : [state.highlight],
      orbit
        ? 0
        : overview > 0
          ? ease((overview - 1.6) / 1.25)
          : state.intensity,
      time,
      center,
      east,
      up,
      distance,
      relief,
      short,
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
    effects.direction.value.set(0, 0);
    if (model) scene.remove(model);
    model =
      leg && !orbit && state.scale > 0 ? models.get(leg.b.mode) : undefined;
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
      const transition = state.scale;
      const size = 1.14 * spec.length * scale * o.scale * transition;
      model.position
        .copy(vehicle)
        .addScaledVector(normal, leg.air ? size * 0.078 : size * 0.003);
      model.scale.setScalar(size);
      // Move the miniature along its viewing ray and shrink by the same
      // factor. Its footprint stays put, but ridges cannot cut off the wheels.
      if (!leg.air) {
        model.position.lerp(camera.position, 0.085);
        model.scale.multiplyScalar(0.915);
      }
      const phase = progress * leg.seconds * o.pace * 2 * Math.PI;
      model.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          obj.material.opacity = state.opacity;
          obj.material.transparent = state.opacity < 1;
        }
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
      if (!leg.air) {
        shadow.position.lerp(camera.position, 0.025);
        shadow.scale.multiplyScalar(0.975);
      }
      shadow.material.uniforms.strength.value =
        spec.shadow * state.opacity * (leg.air ? 0.84 : 1);
      const dir = after.clone().add(before).normalize();
      effects.direction.value.set(dir.dot(east), dir.dot(up));
    }
    lineIndex = 0;
    if (leg) {
      const completed = !!orbit || overview > 0;
      let corners: number[] = [];
      if (!leg.air && leg.route.segments.length > 1) {
        const bucket = Math.round(Math.log2(distance / short));
        if (!turns.has(leg)) turns.set(leg, new Map());
        const lod = turns.get(leg)!;
        if (!lod.has(bucket)) lod.set(bucket, bends(leg, 2 ** bucket * 0.35));
        corners = lod.get(bucket)!;
      }
      // Preserve the projected path while separating its depth from the
      // interpolated terrain mesh. Never bring a far-side path through Earth.
      const ribbon = (p: V) => {
        if (p.dot(camera.position) > p.lengthSq())
          p.lerp(camera.position, 0.032 * (1 - ease(distance / 0.36)));
        return p;
      };
      const points = (a: number, b: number, count: number) => {
        const samples = Array.from({ length: count + 1 }, (_, k) =>
          mix(a, b, k / count),
        );
        if (corners.length)
          samples.push(...corners.filter((t) => t > a && t < b));
        const path = samples.sort((x, y) => x - y).map(along);
        if (leg.air) return path;
        // Smooth relief across the width of the stroke while retaining the
        // exact horizontal position of every switchback and both endpoints.
        const heights = path.map((p) => p.length());
        for (let j = 1; j < path.length - 1; j++) {
          const r = Math.min(j, path.length - j - 1, 4);
          let sum = 0;
          for (let k = -r; k <= r; k++)
            sum += heights[j + k] * (r + 1 - Math.abs(k));
          path[j].setLength(sum / (r + 1) ** 2);
        }
        return path.map(ribbon);
      };
      // Keep completed legs in the same scene as the active subject.
      if (i > 0 || completed) {
        const history: V[] = [];
        for (const previous of film.legs.slice(
          0,
          completed ? film.legs.length : i,
        )) {
          const count = clamp(Math.round(previous.route.km / 70), 24, 288);
          for (let k = 0; k <= count; k++) {
            const t = k / count,
              n = previous.route.at(t);
            const point = surface(n).addScaledVector(
              n,
              previous.air
                ? Math.sin(Math.PI * t) ** 1.25 *
                    Math.min(0.13, previous.route.km / 35000) *
                    (previous.b.mode === "helicopter" ? 0.35 : 1) *
                    o.altitude
                : distance * 0.00065,
            );
            history.push(previous.air ? point : ribbon(point));
          }
        }
        const bright = orbit ? 1 : ease(overview / 0.7);
        // Trace the hidden portions through the globe for round-the-world trips.
        if (
          overview > 2 &&
          film.destinations.some((p) => unit(p).dot(camera.position) < 1)
        )
          line(
            history,
            theme.route,
            short * 0.005,
            ease(overview - 2),
            true,
            true,
          );
        line(history, "#562609", short * (0.008 + 0.005 * bright), 0.42);
        line(
          history,
          theme.route,
          short * (0.006 + 0.004 * bright),
          0.61 + 0.39 * bright,
        );
      }
      const resolution = leg.air
        ? 144
        : clamp(leg.route.segments.length * 3, 256, 8192);
      const pts = points(0, progress, resolution);
      if (!completed && progress > 0) {
        line(pts, "#522709", short * 0.014, 0.53);
        line(pts, theme.route, short * 0.0105, 0.86);
        const head = points(progress * 0.78, progress, 36);
        line(head, theme.route, short * 0.011, 1);
        line(head, "#ffecac", short * 0.003, 0.92);
        line(
          points(progress * 0.998, progress, 2),
          "#fff5ce",
          short * 0.016,
          1,
        );
      }
      if (!orbit && progress < 1)
        line(
          points(progress, 1, resolution),
          "#ffffff",
          short * 0.004,
          0.58,
          true,
        );
      if (o.contrails && leg.air && progress > 0.03 && progress < 1 && !orbit) {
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
    const occupied = story(
      ctx,
      film,
      state,
      time,
      o,
      camera,
      surface,
      flags,
      !!orbit,
    );
    function label(stop: City, nation = false) {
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
      ctx.font =
        (nation ? "700 16px" : "600 15px") + ' "Manrope Variable",Arial';
      ctx.textAlign = "center";
      ctx.fillStyle = theme.labels;
      const name = nation ? stop.name.toUpperCase() : stop.name;
      const width = Math.min(300, ctx.measureText(name).width);
      const xx = clamp(x, (width / 2 + 6) * m, w - (width / 2 + 6) * m);
      if (
        !occupied.some(
          ([a, b, c]) =>
            Math.abs(a - xx) < ((c + width + 12) * m) / 2 &&
            Math.abs(b - y) < 40 * m,
        )
      ) {
        occupied.push([xx, y, width]);
        ctx.shadowOffsetY = 2 * m;
        ctx.globalAlpha = fade * 0.78;
        ctx.fillText(name, (xx - x) / m, 0, 300);
      }
      ctx.restore();
    }
    if (o.nations && !overview)
      for (const s of atlas.nations)
        if (s.rank <= 3 || distance < 0.75) label(s, true);
    if (o.cities && !overview)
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
