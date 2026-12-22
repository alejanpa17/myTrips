import { perf } from "@/perf/perf";
import * as T from "three";
import { Vector3 as V } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { unitInto, clamp, attitude } from "@/story/timeline";
import { heading } from "./camera";
import { vehicles } from "./vehicles";
import type { Options } from "@/state/config";
import type { Frame, Pose } from "./sceneView";
import type { Pipeline } from "./pipeline";
import type { RouteSampler } from "./routeSampler";
export function createModels() {
  const models = new Map<string, T.Group>();
  const gltf = new GLTFLoader();
  async function loadModel(mode: string) {
    if (!models.has(mode))
      models.set(mode, (await gltf.loadAsync("./" + mode + ".glb")).scene);
  }
  return { models, loadModel };
}
const shadowRotation = new T.Quaternion().setFromAxisAngle(
  new V(1, 0, 0),
  -Math.PI / 2,
);
export function createVehicleLayer(
  { scene, camera, effects }: Pipeline,
  models: Map<string, T.Group>,
  { surface, along }: RouteSampler,
) {
  let oldModel: T.Group | undefined;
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
  const before = new V(),
    after = new V(),
    here = new V(),
    dir = new V(),
    departing = new V();
  function animate(
    group: T.Group,
    progress: number,
    seconds: number,
    opacity: number,
    time: number,
    paint: string,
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
  return function update(
    state: Frame,
    pose: Pose,
    time: number,
    o: Options,
    projectOptions: Options,
    arcSize: number,
  ) {
    const { leg, normal, progress } = state;
    const { distance, scale, vehicle, orbit, east, up } = pose;
    const spec = vehicles[leg?.b.mode ?? "plane"];
    perf?.start("vehicle animate/traverse");
    depthPass.clear();
    if (model) scene.remove(model);
    if (oldModel) scene.remove(oldModel);
    const old = state.outgoing;
    if (old && !orbit) {
      const mode = old.b.mode;
      // The shortest departure gap equals the 100 ms touchdown shrink.
      oldModel = models.get(mode)!;
      const n = unitInto(old.b, departing),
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
        time,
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
      here.copy(vehicle);
      before.copy(here).sub(along(clamp(progress - delta), dir));
      along(clamp(progress + delta), after).sub(here);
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
      animate(model, progress, leg.travel, state.opacity, time, o.paint);
      if (state.opacity < 1) fadeDepth(model);
      shadow.position
        .copy(surface(normal))
        .addScaledVector(normal, distance * 0.002)
        .addScaledVector(
          east,
          leg.air ? arcSize * 0.31 * Math.sin(progress * Math.PI) : 0,
        );
      shadow.quaternion.copy(model.quaternion).multiply(shadowRotation);
      shadow.scale.set(size * 1.35, size * (leg.air ? 1.1 : 0.7), 1);
      if (!leg.air) {
        shadow.position.lerp(camera.position, 0.025);
        shadow.scale.multiplyScalar(0.975);
      }
      shadow.material.uniforms.strength.value =
        spec.shadow *
        state.opacity *
        (o.paint.toLowerCase() === "#ffffff" ? 1.12 : leg.air ? 0.84 : 1);
      dir.copy(after).add(before).normalize();
      effects.direction.value.set(dir.dot(east), dir.dot(up));
    }
    perf?.end("vehicle animate/traverse");
  };
}
