import { perf } from "@/perf/perf";
import * as T from "three";
import { quad, sky, post } from "./earth";
import { createOverlay } from "./overlay";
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
export function createPipeline(
  canvas: HTMLCanvasElement,
  antialias: boolean,
  globe: T.Object3D,
) {
  const preview = createRenderer(canvas, antialias);
  let renderer = preview;
  let offscreen: T.WebGLRenderer | undefined;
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
  terrain.add(back, globe);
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
  function current() {
    if (renderer === offscreen && renderer.getContext().isContextLost())
      throw Error(
        "Export lost its WebGL context. Retry at a lower resolution.",
      );
    return renderer;
  }
  function render(metrics?: Record<string, number>) {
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
  function dispose() {
    for (const context of [preview, offscreen]) {
      context?.dispose();
      context?.forceContextLoss();
    }
  }
  return {
    scene,
    camera,
    sun,
    back,
    effects,
    overlay,
    resize,
    exportCanvas,
    current,
    render,
    dispose,
  };
}
export type Pipeline = ReturnType<typeof createPipeline>;
