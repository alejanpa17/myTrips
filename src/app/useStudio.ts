import { useEffect, useMemo, useRef, useState } from "react";
import { createStudio, type Studio } from "@/render/studio";
import { timeline } from "@/story/timeline";
import { useRoads } from "@/state/useRoads";
import { useStore } from "@/state/store";
export function useStudio(notice: (text: string) => void) {
  const ready = useStore((s) => s.ready);
  const settings = useStore((s) => s.settings);
  const stops = useStore((s) => s.trip.stops);
  const o = useStore((s) => s.trip.options);
  const [instance, setStudio] = useState<Studio>();
  const [preparing, load] = useState("Loading Earth");
  const canvas = useRef<HTMLCanvasElement>(null);
  const { antialias } = settings;
  const studio = instance?.antialias === antialias ? instance : undefined;
  const roads = useRoads(stops, settings, ready);
  const {
    pace,
    highlight,
    transition,
    minLeg,
    maxLeg,
    intro,
    outro,
    burst,
    vehicleFade,
    fps,
  } = o;
  const film = useMemo(
    () =>
      timeline(
        roads.resolved,
        {
          pace,
          highlight,
          transition,
          minLeg,
          maxLeg,
          intro,
          outro,
          burst,
          vehicleFade,
          fps,
        },
        studio?.locate,
      ),
    [
      roads.resolved,
      pace,
      highlight,
      transition,
      minLeg,
      maxLeg,
      intro,
      outro,
      burst,
      vehicleFade,
      fps,
      studio,
    ],
  );
  const [prepared, setPrepared] = useState<typeof film>();
  // WebGL context attributes are fixed at creation. The keyed canvas and
  // its renderer change together, leaving the editor and playhead intact.
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    setStudio(undefined);
    load("Loading Earth");
    createStudio(canvas.current!, antialias, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setStudio(next);
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        load("");
        notice("Could not initialize WebGL2. " + e);
      });
    return () => controller.abort();
  }, [ready, antialias, notice]);
  useEffect(() => {
    if (!studio || !ready || roads.loading) return;
    const controller = new AbortController();
    load("Preparing route");
    studio
      .prepare(film, settings, controller.signal, (n) =>
        load("Terrain " + Math.round(n * 100) + "%"),
      )
      .then((errors) => {
        if (controller.signal.aborted) return;
        setPrepared(film);
        notice(errors.join(" "));
        load("");
      })
      .catch((e) => {
        if (!controller.signal.aborted) {
          setPrepared(film);
          load("");
          notice(String(e));
        }
      });
    return () => controller.abort();
  }, [studio, film, settings, ready, roads.loading, notice]);
  const loading =
    roads.loading ||
    preparing ||
    (studio && prepared !== film ? "Preparing route" : "");
  const fallback = film.legs.some((l) => !l.air && l.b.track === undefined);
  const routed = film.legs.some(
    (l, i) =>
      !l.air &&
      l.b.track !== undefined &&
      (stops[i + 1].track === undefined || l.b.pathSource === "road"),
  );
  return {
    canvas,
    studio,
    film,
    loading,
    routed,
    fallback,
    consent: roads.consent,
  };
}
