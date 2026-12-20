import { Vector3 as V } from "three";
import { arc, clamp, ease, mix, rad, unit, type Film } from "./timeline";

type Leg = Film["legs"][number];
const pole = new V(0, 1, 0);
const smooth = (t: number) =>
  clamp(t) ** 3 * (10 + clamp(t) * (-15 + 6 * clamp(t)));
export function framing(
  film: Film,
  time: number,
  aspect: number,
  zoom: number,
  tilt: number,
  rotation: number,
) {
  const { leg, normal, i, progress, landed, overview } = film.frame(time);
  const narrow = Math.min(1, aspect);
  const wide = aspect >= 1.45;
  const close = smooth(overview / 3.65);
  const globe = wide ? 0.9 : aspect < 0.7 ? 0.87 : 0.65;
  const far = Math.sqrt(1 + 1 / (0.32492 * narrow * globe) ** 2) - 1;
  function pair(l: Leg, p: V, cruise = 0) {
    const rest = arc(p, unit(l.b));
    const angle = rest.km / 6371;
    const span = Math.min(1.15, angle);
    const fit = (2.26 * span + Math.max(0, angle - span) * 0.65) / narrow;
    const stop =
      clamp(l.route.km / 9300, 0.004, l.air ? 0.175 : 0.045) / narrow;
    // Give the wing tips room at cruise. Near-antipodal pairs need a more
    // distant eye or their pins fall just behind the visible horizon.
    const lead = 0.5 - 0.055 * cruise * (1 - ease((angle - 1.6) / 0.7));
    const horizon =
      angle > 2 ? 1 / Math.max(0.045, Math.cos(angle * (1 - lead))) - 0.82 : 0;
    const room = Math.max(
      horizon,
      Math.hypot(fit * Math.max(0.99, 1 / zoom), stop / zoom),
    );
    const mid = rest.at(lead);
    const pitch = (l.air ? 0.49 : 0.66) * tilt * (1 - ease(angle / 1.26));
    return { center: mid, distance: room, pitch };
  }
  let view = leg
    ? pair(leg, normal, Math.sin(progress * Math.PI))
    : { center: normal, distance: 1.55, pitch: 0.22 };
  function blend(target: typeof view, t: number) {
    const distance = Math.exp(
      mix(Math.log(view.distance), Math.log(target.distance), t),
    );
    // Couple pan to the dolly so that a nearby stop doesn't whip out of frame.
    const delta = target.distance - view.distance;
    const pan = Math.abs(delta) < 1e-6 ? t : (distance - view.distance) / delta;
    view = {
      center: arc(view.center, target.center).at(pan),
      distance,
      pitch: mix(view.pitch, target.pitch, t),
    };
  }
  if (leg) {
    const next = film.legs[i + 1];
    if (landed >= 0 && next) {
      blend(
        pair(next, unit(next.a)),
        smooth((time - next.start + 0.85) / 1.32),
      );
    } else if (i > 0 && time < leg.start + 0.47) {
      view = pair(film.legs[i - 1], normal);
      blend(pair(leg, normal), smooth((time - leg.start + 0.85) / 1.32));
    }
    if (i === 0 && time < leg.takeoff) {
      const intro = 1 - ease(time / leg.takeoff);
      view.distance *= 1 + 0.22 * intro;
      view.center.applyAxisAngle(
        pole,
        rotation * rad * intro * Math.min(0.12, view.distance * 0.05),
      );
    }
    if (overview > 0) {
      const turn =
        (overview - 4.5) * 0.009 + rotation * rad * Math.sin(close * Math.PI);
      blend(
        {
          center: film.center.clone().applyAxisAngle(pole, turn),
          distance: far,
          pitch: 0,
        },
        close,
      );
    }
  }
  const fly = Math.sin(progress * Math.PI);
  const { center, distance, pitch } = view;
  const east = pole.clone().cross(center);
  if (east.lengthSq() < 1e-10) east.set(1, 0, 0);
  return {
    center,
    distance,
    pitch: clamp(pitch, 0, 1),
    east: east.normalize(),
    fly,
    close,
    wide,
    shiftX: wide ? 0.2 * close : 0,
    shiftY: wide ? 0 : (aspect < 0.85 ? 0.114 : 0.133) * close,
  };
}
