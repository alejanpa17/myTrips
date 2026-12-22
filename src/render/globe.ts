import * as T from "three";
import { Vector3 as V } from "three";
import { geo, type Film } from "@/story/timeline";
import { earth, Relief } from "./earth";
import { loadAtlas } from "./atlas";
import type { Sources } from "@/state/config";
import { prepareTerrain, type Provider } from "./terrain";
export async function createGlobe(
  signal: AbortSignal,
  loadModel: (mode: string) => Promise<void>,
) {
  const loader = new T.TextureLoader();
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
  const base = new Relief(new Uint16Array(dem));
  let relief: Provider = base;
  const map = earth(world, depth, atlas);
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
  const point = { lat: 0, lon: 0 };
  function surface(p: V, gain: number, target: V) {
    return target
      .copy(p)
      .multiplyScalar(1 + relief.sample(geo(p, point)) * gain);
  }
  function pick(camera: T.PerspectiveCamera, x: number, y: number) {
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - 2 * y), camera);
    const p = ray.intersectObject(map.object)[0]?.point;
    return p && geo(p.normalize());
  }
  function dispose() {
    flags.close();
    atlas.bitmap.close();
  }
  return {
    map,
    atlas,
    flags,
    prepare,
    pick,
    surface,
    dispose,
    get relief() {
      return relief;
    },
  };
}
export type Globe = Awaited<ReturnType<typeof createGlobe>>;
