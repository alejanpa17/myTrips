import { perf } from "@/perf/perf";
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
} from "@/story/timeline";
import { earth, quad, sky, post, Relief } from "./earth";
import { loadAtlas } from "./atlas";
import { defaults, type Options, type Sources } from "@/state/config";
import { framing, heading, revealAmount } from "./camera";
import { bends, flightRadius } from "@/story/travel";
import { story, labelPill } from "@/story/story";
import { createOverlay } from "./overlay";
import { vehicles } from "./vehicles";
import { prepareTerrain, type Provider } from "./terrain";

type City = {
  cc?: string;
  id?: string;
  name: string;
  lat: number;
  lon: number;
};

function createRenderer(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  antialias: boolean,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias,
    alpha: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  return renderer;
}

export async function createStudio(
  canvas: HTMLCanvasElement,
  antialias: boolean,
  signal: AbortSignal,
) {
  const loader = new T.TextureLoader();
  const models = new Map<string, T.Group>();
  const gltf = new GLTFLoader();
  async function loadModel(mode: string) {
    if (!models.has(mode))
      models.set(mode, (await gltf.loadAsync("./" + mode + ".glb")).scene);
  }
  let oldModel: T.Group | undefined;

  const [world, depth, dem, atlas, flags] = await Promise.all([
    loader.loadAsync("./earth.jpg"),
    loader.loadAsync("./depth.jpg"),
    fetch("./heights.bin", { signal }).then((r) => r.arrayBuffer()),
    loadAtlas(),
    fetch("./flags.png", { signal })
      .then((r) => r.blob())
      .then((blob) => createImageBitmap(blob)),
    loadModel("plane"),
    document.fonts.load('800 32px "Manrope Variable"'),
  ]);
  signal.throwIfAborted();
  const preview = createRenderer(canvas, antialias);
  let renderer = preview;
  let offscreen: T.WebGLRenderer | undefined;
  signal.addEventListener(
    "abort",
    () => {
      for (const context of [preview, offscreen]) {
        context?.dispose();
        context?.forceContextLoss();
      }
      flags.close();
      atlas.bitmap.close();
    },
    { once: true },
  );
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
  perf?.setup(renderer.getContext() as WebGL2RenderingContext);
  const overlay = createOverlay(scene);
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
  // During a fade write the nearest vehicle surface to depth first. Only the
  // frontmost fragments then blend over the shadow, trail and map.
  const depthPass = new T.Group();
  scene.add(depthPass);
  const depthOnly = new T.MeshBasicMaterial({
    transparent: true,
    colorWrite: false,
    depthWrite: true,
  });
  const masks = new WeakMap<T.Mesh, T.Mesh>();
  function fadeDepth(group: T.Group) {
    group.updateMatrixWorld(true);
    group.traverse((part) => {
      if (!(part instanceof T.Mesh)) return;
      let mask = masks.get(part);
      if (!mask) {
        mask = new T.Mesh(part.geometry, depthOnly);
        mask.renderOrder = 5;
        mask.matrixAutoUpdate = false;
        masks.set(part, mask);
      }
      mask.matrix.copy(part.matrixWorld);
      mask.matrixWorldNeedsUpdate = true;
      depthPass.add(mask);
    });
  }
  // Preview and export take turns drawing the same prepared scene. Keep
  // the export context for retries, but release its large drawing buffer.
  function resize(w: number, h: number, next = preview) {
    const switching = renderer !== next;
    if (switching) {
      if (renderer === offscreen) renderer.setSize(1, 1, false);
      renderer = next;
      perf?.setup(renderer.getContext() as WebGL2RenderingContext);
    }
    if (
      !switching &&
      target.width === w &&
      target.height === h &&
      renderer.domElement.width === w &&
      renderer.domElement.height === h
    )
      return;
    renderer.setSize(w, h, false);
    target.setSize(w, h);
    effects.texel.value.set(1 / w, 1 / h);
    overlay.resize(w, h);
    camera.aspect = w / h;
  }
  function exportCanvas(
    w: number,
    h: number,
  ): HTMLCanvasElement | OffscreenCanvas {
    if (!offscreen && typeof OffscreenCanvas !== "undefined") {
      try {
        offscreen = createRenderer(new OffscreenCanvas(1, 1), antialias);
      } catch {
        // Some browsers support 2D OffscreenCanvas but lack offscreen WebGL2.
      }
    }
    const next =
      offscreen && !offscreen.getContext().isContextLost()
        ? offscreen
        : preview;
    resize(w, h, next);
    return next.domElement;
  }
  let lineIndex = 0;
  const lines: Line2[] = [];
  function line(
    points: V[],
    color: string,
    width: number,
    opacity: number,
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
      } catch {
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
    if (renderer === offscreen && renderer.getContext().isContextLost())
      throw Error(
        "Export lost its WebGL context. Retry at a lower resolution.",
      );
    const metrics = perf?.begin(time);
    const state = film.frame(time);
    perf?.end("film.frame");
    const projectOptions = o;
    if (state.leg?.b.vehicle) o = { ...o, ...state.leg.b.vehicle };
    const { leg, normal, i, progress, finale: overview } = state;
    const { width: w, height: h } = renderer.domElement,
      short = Math.min(w, h);
    const spec = vehicles[leg?.b.mode ?? "plane"],
      theme = o.theme;
    const surface = (p: V) =>
      p.clone().multiplyScalar(1 + relief.sample(geo(p)) * theme.relief);
    perf?.start("framing");
    const view = framing(
      film,
      time,
      camera.aspect,
      o.zoom,
      o.pitch,
      o.rotation,
    );
    perf?.end("framing");
    const distance = orbit?.distance ?? view.distance;
    if (metrics) {
      metrics.terrainVertices =
        map.object.geometry.getAttribute("position").count;
      metrics.distance = distance;
      metrics.overview = Number(state.phase === "overview");
    }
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
    if (leg && !orbit)
      focus.setLength(mix(vehicle.length(), focus.length(), view.close));
    const shiftX = orbit ? 0 : view.shiftX,
      shiftY = orbit ? 0 : view.shiftY;
    camera.setViewOffset(w, h, w * shiftX, h * shiftY, w, h);
    back.material.uniforms.shift.value.set(shiftX, -shiftY);
    camera.position.copy(focus).addScaledVector(offset, distance);
    camera.up.copy(up).applyAxisAngle(offset, orbit ? 0 : -0.035 * fly);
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
    perf?.start("map.update");
    map.update(
      o,
      film.stops.slice(0, i + 1 + Number(progress >= 1)).map((s) => s.cc),
      overview > 1.6 ? film.countries : [state.highlight],
      orbit
        ? 0
        : overview > 1.6
          ? ease((overview - 1.6) / 1.25)
          : state.intensity * (1 - ease((overview - 1.15) / 0.45)),
      time,
      center,
      east,
      up,
      distance,
      relief,
    );
    perf?.end("map.update");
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
    function animate(
      group: T.Group,
      progress: number,
      seconds: number,
      opacity: number,
      paint = o.paint,
    ) {
      const phase = progress * seconds * 2 * Math.PI;
      group.traverse((obj) => {
        if (obj instanceof T.Mesh) {
          obj.renderOrder = 6;
          obj.material.depthWrite = opacity === 1;
          obj.material.opacity = opacity;
          if (obj.material.transparent !== opacity < 1) {
            obj.material.transparent = opacity < 1;
            obj.material.needsUpdate = true;
          }
          if (obj.material.name === "paint") {
            obj.material.color.set(paint);
            obj.material.roughness =
              paint.toLowerCase() === "#ffffff" ? 0.54 : 0.27;
          }
        }
        if (obj.name === "rotor") obj.rotation.y = time * 29;
        if (obj.name.startsWith("wheel")) obj.rotation.z = -phase * 1.6;
        const swing = Math.cos(phase) - 1;
        if (obj.name.startsWith("leg"))
          obj.rotation.z = (obj.name === "legA" ? 1 : -1) * swing * 0.4;
        if (obj.name.startsWith("arm"))
          obj.rotation.z = (obj.name === "armA" ? -1 : 1) * swing * 0.58;
      });
    }
    perf?.start("vehicle animate/traverse");
    depthPass.clear();
    if (model) scene.remove(model);
    if (oldModel) scene.remove(oldModel);
    const old = state.outgoing;
    if (old && !orbit) {
      const mode = old.b.mode;
      // The shortest departure gap equals the 100 ms touchdown shrink.
      oldModel = models.get(mode)!;
      const n = unit(old.b),
        size =
          1.14 *
          vehicles[mode].length *
          scale *
          (old.b.vehicle?.scale ?? projectOptions.scale) *
          state.shrink;
      oldModel.quaternion.copy(attitude(heading(old, 1, distance), n));
      oldModel.position
        .copy(surface(n))
        .addScaledVector(n, size * (old.air ? 0.078 : 0.003));
      oldModel.scale.setScalar(size);
      if (!old.air) {
        oldModel.position.lerp(camera.position, 0.085);
        oldModel.scale.multiplyScalar(0.915);
      }
      animate(
        oldModel,
        1,
        old.travel,
        1,
        old.b.vehicle?.paint ?? projectOptions.paint,
      );
      scene.add(oldModel);
    }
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
      if (!leg.air)
        model.quaternion.copy(
          attitude(heading(leg, progress, distance), normal, bank),
        );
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
      animate(model, progress, leg.travel, state.opacity);
      if (state.opacity < 1) fadeDepth(model);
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
        spec.shadow *
        state.opacity *
        (o.paint.toLowerCase() === "#ffffff" ? 1.12 : leg.air ? 0.84 : 1);
      const dir = after.clone().add(before).normalize();
      effects.direction.value.set(dir.dot(east), dir.dot(up));
    }
    perf?.end("vehicle animate/traverse");
    perf?.start("lines");
    lineIndex = 0;
    if (leg) {
      const completed = state.phase === "overview";
      function stations(routeLeg: typeof leg) {
        if (routeLeg.air || routeLeg.route.segments.length < 2) return [];
        const bucket = Math.round(Math.log2(distance / short));
        if (!turns.has(routeLeg)) turns.set(routeLeg, new Map());
        const lod = turns.get(routeLeg)!;
        if (!lod.has(bucket))
          lod.set(bucket, bends(routeLeg, 2 ** bucket * 0.35));
        return lod.get(bucket)!;
      }
      const corners = stations(leg);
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
          const samples = Array.from(
            { length: count + 1 },
            (_, k) => k / count,
          );
          // Keep the same switchbacks when a road passes into the history layer.
          const retained = stations(previous);
          if (retained.length) samples.push(...retained);
          for (const t of samples.sort((a, b) => a - b)) {
            const n = previous.route.at(t);
            const point = surface(n).addScaledVector(
              n,
              previous.air
                ? Math.sin(Math.PI * t) ** 1.25 *
                    Math.min(0.13, previous.route.km / 35000) *
                    (previous.b.mode === "helicopter" ? 0.35 : 1) *
                    (previous.b.vehicle?.altitude ?? projectOptions.altitude)
                : distance * 0.00065,
            );
            history.push(previous.air ? point : ribbon(point));
          }
        }
        const bright = ease(overview / 0.7);
        // Trace the hidden portions through the globe for round-the-world trips.
        if (
          overview > 2 &&
          film.destinations.some((p) => unit(p).dot(camera.position) < 1)
        )
          line(history, theme.route, short * 0.005, ease(overview - 2), true);
        line(history, "#562609", short * (0.008 + 0.005 * bright), 0.42);
        line(
          history,
          theme.route,
          short * (0.006 + 0.004 * bright),
          0.5 + 0.3 * bright,
        );
      }
      const resolution = leg.air
        ? 144
        : clamp(Math.ceil(leg.route.km / (distance * 8)), 256, 1600);
      if (!completed && progress > 0) {
        const pts = points(0, progress, resolution);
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
      if (o.contrails && leg.air && progress > 0 && progress < 1 && !orbit) {
        const tail = points(Math.max(0, progress - 0.12), progress, 26);
        const side = leg.route.segments[0].axis;
        for (const sign of [-1, 1])
          line(
            tail.map((p) =>
              p.clone().addScaledVector(side, scale * sign * 0.026),
            ),
            "#ffffff",
            short * 0.0025,
            0.54 *
              state.opacity *
              ease(progress / 0.035) *
              (1 - ease((progress - 0.92) / 0.08)),
          );
      }
    }
    for (let j = lineIndex; j < lines.length; j++) lines[j].visible = false;
    perf?.end("lines");
    perf?.start("night lights");
    const lightCount = theme.lights ? Math.min(cities.length, 9000) : 0;
    overlay.begin(
      theme.route,
      film.stops.length,
      lightCount,
      perf?.fullOverlay,
    );
    const m = short / 720;
    if (lightCount) {
      for (let i = 0; i < lightCount; i++) {
        const city = cities[i];
        const p = unit(city);
        if (p.dot(camera.position) <= 1) continue;
        if (metrics) metrics.projected++;
        const q = surface(p).project(camera);
        if (Math.abs(q.x) > 1 || Math.abs(q.y) > 1) continue;
        const x = ((q.x + 1) * w) / 2,
          y = ((1 - q.y) * h) / 2;
        overlay.light(
          x / m,
          y / m,
          clamp(2 + 1 / distance, 2, 12),
          theme.lights,
        );
      }
    }
    perf?.end("night lights");
    perf?.start("story()");
    const occupied = story(
      overlay,
      film,
      state,
      o,
      camera,
      surface,
      flags,
      !!orbit,
      revealAmount(
        film,
        time,
        camera.aspect,
        o.zoom,
        o.pitch,
        o.reveal,
        o.altitude,
      ),
    );
    perf?.end("story()");
    perf?.start("label layout");
    function label(stop: City, nation = false) {
      const n = unit(stop);
      if (n.dot(camera.position) <= surface(n).length()) return;
      if (metrics && !nation) metrics.projected++;
      const q = surface(n).project(camera);
      const x = ((q.x + 1) * w) / 2,
        y = ((1 - q.y) * h) / 2;
      if (x < 0 || x > w || y < 0 || y > h) return;

      const fade = ease(Math.min(x, w - x, y, h - y) / (25 * m));
      const name = nation ? stop.name.toUpperCase() : stop.name;
      if (metrics && !nation) metrics.labels++;
      const pill = labelPill(
        overlay,
        flags,
        theme,
        name,
        stop.cc ?? stop.id ?? "",
        nation ? 16 : 15,
        300,
      );
      if (
        x > (pill.width * m) / 2 &&
        x < w - (pill.width * m) / 2 &&
        !occupied.some(
          ([a, b, c, height]) =>
            Math.abs(a - x) < ((c + pill.width + 12) * m) / 2 &&
            Math.abs(b - y) < ((height + pill.height + 10) * m) / 2,
        )
      ) {
        occupied.push([x, y, pill.width, pill.height]);
        pill.paint(x / m, y / m, fade * 0.9);
      }
    }
    if (o.nations && !overview)
      for (const s of atlas.nations)
        if (s.rank <= 3 || distance < 0.75) label(s, true);
    if (o.cities && !overview)
      for (const s of cities.slice(0, distance > 0.5 ? 65 : 1200))
        if (!film.stops.some((p) => p.name === s.name && p.cc === s.cc))
          label(s, false);
    perf?.end("label layout");
    perf?.passes();
    renderer.setRenderTarget(target);
    perf?.start("terrain pass");
    renderer.render(terrain, camera);
    perf?.end("terrain pass");
    perf?.count(renderer.info);
    renderer.setRenderTarget(null);
    perf?.start("scene pass");
    perf?.start("overlay upload");
    overlay.upload(renderer, metrics);
    perf?.end("overlay upload");
    renderer.render(scene, camera);
    overlay.finish();
    perf?.end("scene pass");
    perf?.count(renderer.info);
    perf?.done();
  }
  function pick(x: number, y: number) {
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - 2 * y), camera);
    const p = ray.intersectObject(map.object)[0]?.point;
    return p && geo(p.normalize());
  }
  return {
    antialias,
    draw,
    resize,
    exportCanvas,
    prepare,
    pick,
    nations: atlas.nations,
    locate: map.locate,
  };
}
export type Studio = Awaited<ReturnType<typeof createStudio>>;
