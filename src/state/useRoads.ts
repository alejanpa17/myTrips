import { useEffect, useMemo, useState } from "react";
import type { Sources } from "./config";
import type { Stop } from "@/story/timeline";
import { needsRoad, resolveRoads } from "./routing";

export function useRoads(stops: Stop[], settings: Sources, ready: boolean) {
  const [revision, reconnect] = useState(0);
  useEffect(() => {
    function online() {
      reconnect((n) => n + 1);
    }
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, []);
  const request = useMemo(
    () => ({ stops, settings, revision }),
    [stops, settings, revision],
  );
  const [result, save] = useState<{ request: typeof request; stops: Stop[] }>();
  const [progress, setProgress] = useState("");
  const needed = ready && stops.some(needsRoad);
  const consent = needed && settings.roads === null;
  const pending = needed && !!settings.roads && result?.request !== request;
  useEffect(() => {
    if (!pending) return;
    const controller = new AbortController();
    resolveRoads(stops, settings, controller.signal, (n, total) =>
      setProgress("Finding roads " + n + " / " + total),
    )
      .then((resolved) => {
        if (!controller.signal.aborted) save({ request, stops: resolved });
      })
      .catch(() => {
        if (!controller.signal.aborted) save({ request, stops });
      });
    return () => controller.abort();
  }, [request, pending, stops, settings]);
  return {
    consent,
    loading: consent
      ? "Road routing"
      : pending
        ? progress || "Finding roads"
        : "",
    resolved: result?.request === request ? result.stops : stops,
  };
}
