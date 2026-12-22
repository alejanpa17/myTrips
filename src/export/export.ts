import { perf } from "@/perf/perf";
import {
  CanvasSource,
  Output,
  Mp4OutputFormat,
  BufferTarget,
  AudioBufferSource,
} from "mediabunny";
export type OutputSettings = {
  width: number;
  height: number;
  fps: number;
  bitrate: number;
};
export async function checkVideo(settings: OutputSettings) {
  const { width, height, fps, bitrate } = settings;
  if (!window.VideoEncoder)
    throw Error("WebCodecs is unavailable. Use Chrome or Edge over HTTPS.");
  const config = {
    codec:
      width * height > 2073600
        ? "avc1.640034"
        : width * height > 921600
          ? "avc1.64002a"
          : "avc1.420020",
    width,
    height,
    framerate: fps,
    bitrate,
    latencyMode: "quality",
    avc: { format: "avc" },
  } satisfies VideoEncoderConfig;
  if (!(await VideoEncoder.isConfigSupported(config)).supported)
    throw Error(
      "This device cannot encode this H.264 size and frame rate. Try a smaller size or 30 fps.",
    );
  return config;
}

export async function encode(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  config: Awaited<ReturnType<typeof checkVideo>>,
  credit: string | undefined,
  count: number,
  draw: (time: number) => void,
  report: (p: number) => void,
  signal: AbortSignal,
  sound?: AudioBuffer,
) {
  signal.throwIfAborted();
  const { framerate: fps, bitrate } = config;
  if (
    sound &&
    (!window.AudioEncoder ||
      !(
        await AudioEncoder.isConfigSupported({
          codec: "mp4a.40.2",
          sampleRate: sound.sampleRate,
          numberOfChannels: sound.numberOfChannels,
          bitrate: 160000,
        })
      ).supported)
  )
    throw Error(
      "AAC encoding is unavailable. Mute music to export a silent MP4.",
    );
  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: "in-memory" }),
    target,
  });
  // Metadata travels with the downloaded file without covering the map.
  output.setMetadataTags({
    comment: [
      "Adapted Earth texture by Solar System Scope (https://www.solarsystemscope.com/textures/) and places by GeoNames (https://www.geonames.org/), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).",
      "Map data by Natural Earth and OurAirports. Relief and bathymetry adapted from NOAA NCEI ETOPO 2022 (https://doi.org/10.25921/fd45-gt74).",
      "Terrain by Mapzen and contributors (https://github.com/tilezen/joerd/blob/master/docs/attribution.md).",
      credit,
    ]
      .filter(Boolean)
      .join(" "),
  });
  const video = new CanvasSource(canvas, {
    codec: "avc",
    fullCodecString: config.codec,
    bitrate,
    latencyMode: config.latencyMode,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(video, { frameRate: fps });
  const audio = sound
    ? new AudioBufferSource({ codec: "aac", bitrate: 160000 })
    : null;
  if (audio) output.addAudioTrack(audio);
  try {
    if (perf) perf.video = {};
    const total = perf?.clock();
    signal.throwIfAborted();
    await output.start();
    if (audio && sound) {
      await audio.add(sound);
      audio.close();
    }
    for (let n = 0; n < count; n++) {
      signal.throwIfAborted();
      const time = n / fps;
      draw(time);
      // CanvasSource takes seconds and waits for encoder and writer capacity.
      const start = perf?.clock();
      await video.add(time, 1 / fps);
      perf?.add("canvasAdd", start!);
      if (n % 4 === 0 || n + 1 === count) report((n + 1) / count);
    }
    signal.throwIfAborted();
    const finalize = perf?.clock();
    await output.finalize();
    signal.throwIfAborted();
    perf?.add("finalize", finalize!);
    perf?.add("total", total!);
    return new Blob([target.buffer!], { type: "video/mp4" });
  } finally {
    if (output.state !== "finalized") await output.cancel();
  }
}
