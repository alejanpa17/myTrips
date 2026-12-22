import { useMemo, useEffect, useRef, useState } from "react";
import type { DB } from "@/search/directory";
import type { Studio } from "@/render/studio";
import type { Film } from "@/story/timeline";
import { score } from "@/export/audio";
import { filename } from "@/state/routeFile";
import { useStore } from "@/state/store";
import type { Panel, OpenPanel } from "./panels";
import { videoSize } from "./video";
export function useExportFlow({
  studio,
  db,
  film,
  routed,
  panel,
  set,
}: {
  studio?: Studio;
  db?: DB;
  film: Film;
  routed: boolean;
  panel: Panel;
  set: OpenPanel;
}) {
  const o = useStore((s) => s.trip.options);
  const name = useStore((s) => s.trip.name);
  const credit = useStore((s) => s.settings.credit);
  const { fps } = o;
  const [error, fail] = useState("");
  const [progress, report] = useState<{
    fraction: number;
    remaining?: number;
  }>();
  const [resolution, size] = useState(1080);
  const abort = useRef<AbortController>(null);
  const busy = progress !== undefined;
  const output = videoSize(o.aspect, resolution);
  // The first hardware capability check can take a second. Share it with
  // Download only while the dialog and its output settings stay the same.
  const prepareVideo = useMemo(() => {
    if (panel !== "Export video") return;
    const { width, height } = videoSize(o.aspect, resolution);
    async function prepare() {
      const { checkVideo, encode } = await import("@/export/export");
      const config = await checkVideo({
        width,
        height,
        fps,
        bitrate: Math.round(width * height * fps * 0.24),
      });
      return { encode, config };
    }
    let pending: ReturnType<typeof prepare> | undefined;
    return () => (pending ??= prepare());
  }, [o.aspect, resolution, fps, panel]);
  useEffect(() => {
    void prepareVideo?.().catch(() => {});
  }, [prepareVideo]);
  async function download() {
    if (!studio || busy || !prepareVideo) return;
    fail("");
    report({ fraction: 0 });
    const controller = new AbortController();
    abort.current = controller;
    try {
      await document.fonts.ready;
      const { encode, config } = await prepareVideo();
      controller.signal.throwIfAborted();
      const source = studio.exportCanvas(output.width, output.height);
      let firstFrame: number | undefined;
      const blob = await encode(
        source,
        config,
        [
          credit,
          routed
            ? "Routing via OSRM. © OpenStreetMap contributors, ODbL. https://www.openstreetmap.org/copyright"
            : "",
        ]
          .filter(Boolean)
          .join(" "),
        film.frameCount,
        (t) => studio.draw(film, t, o, db?.cities),
        (fraction) => {
          // Exclude initial shader compilation and GPU uploads from the estimate.
          const now = performance.now();
          firstFrame ??= now;
          const rendered = Math.round(fraction * film.frameCount);
          const left = film.frameCount - rendered;
          const remaining =
            rendered > 1 && left > 0
              ? Math.max(
                  1,
                  Math.ceil(
                    ((now - firstFrame) * left) / (1000 * (rendered - 1)),
                  ),
                )
              : undefined;
          report({ fraction, remaining });
        },
        controller.signal,
        o.sound ? score(film.duration, o.volume) : undefined,
      );
      const a = document.createElement("a");
      a.download = filename(name, "mp4");
      a.href = URL.createObjectURL(blob);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      set("Export complete");
    } catch (e) {
      if (!controller.signal.aborted) fail(String(e));
    } finally {
      report(undefined);
    }
  }
  return {
    busy,
    download,
    progress,
    resolution,
    size,
    output,
    error,
    clearError: () => fail(""),
    cancel: () => abort.current?.abort(),
  };
}
export type ExportFlow = ReturnType<typeof useExportFlow>;
