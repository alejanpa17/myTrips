import { perf } from "@/perf/perf";
import { type Film } from "@/story/timeline";
import { defaults, type Options } from "@/state/config";
import { createPipeline } from "./pipeline";
import { createGlobe } from "./globe";
import { createModels, createVehicleLayer } from "./vehicleLayer";
import { createRouteLines } from "./routeLines";
import { createLabels, type City } from "./labels";
import { createRouteSampler } from "./routeSampler";
import { createSceneView, type Orbit } from "./sceneView";
const noCities: City[] = [];
export async function createStudio(
  canvas: HTMLCanvasElement,
  antialias: boolean,
  signal: AbortSignal,
) {
  const { models, loadModel } = createModels();
  const globe = await createGlobe(signal, loadModel);
  signal.throwIfAborted();
  const pipeline = createPipeline(canvas, antialias, globe.map.object);
  signal.addEventListener(
    "abort",
    () => {
      pipeline.dispose();
      globe.dispose();
    },
    { once: true },
  );
  const sampler = createRouteSampler(globe);
  const updateView = createSceneView(pipeline, globe, sampler);
  const animate = createVehicleLayer(pipeline, models, sampler);
  const routes = createRouteLines(pipeline, sampler);
  const labels = createLabels(pipeline, globe, sampler);
  const overrides = { ...defaults };
  function draw(
    film: Film,
    time: number,
    projectOptions: Options = defaults,
    cities: City[] = noCities,
    orbit?: Orbit,
  ) {
    const renderer = pipeline.current();
    const metrics = perf?.begin(time);
    const state = film.frame(time);
    perf?.end("film.frame");
    const vehicle = state.leg?.b.vehicle;
    const o = vehicle
      ? Object.assign(overrides, projectOptions, vehicle)
      : projectOptions;
    const { width, height } = renderer.domElement;
    const pose = updateView(film, state, time, o, width, height, orbit);
    if (metrics) {
      metrics.terrainVertices =
        globe.map.object.geometry.getAttribute("position").count;
      metrics.distance = pose.distance;
      metrics.overview = Number(state.phase === "overview");
    }
    animate(state, pose, time, o, projectOptions, sampler.arcSize);
    routes(film, state, pose, o, projectOptions);
    labels(film, state, pose, time, o, cities, metrics);
    pipeline.render(metrics);
  }
  function pick(x: number, y: number) {
    return globe.pick(pipeline.camera, x, y);
  }
  return {
    antialias,
    draw,
    resize: pipeline.resize,
    exportCanvas: pipeline.exportCanvas,
    prepare: globe.prepare,
    pick,
    nations: globe.atlas.nations,
    locate: globe.map.locate,
  };
}
export type Studio = Awaited<ReturnType<typeof createStudio>>;
