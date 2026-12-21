import { perf } from "./perf";
import {
  EncodedPacket,
  EncodedVideoPacketSource,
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
  credit?: string;
};
export async function encode(
  canvas: HTMLCanvasElement,
  settings: OutputSettings,
  count: number,
  draw: (time: number) => void,
  report: (p: number) => void,
  signal: AbortSignal,
  sound?: AudioBuffer,
) {
  const { width, height, fps, bitrate } = settings;
  if (!window.VideoEncoder)
    throw Error("WebCodecs is unavailable. Use Chrome or Edge over HTTPS.");
  const config: VideoEncoderConfig = {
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
  };
  if (!(await VideoEncoder.isConfigSupported(config)).supported)
    throw Error(
      "This device cannot encode this H.264 size and frame rate. Try a smaller size or 30 fps.",
    );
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
      settings.credit,
    ]
      .filter(Boolean)
      .join(" "),
  });
  const video = new EncodedVideoPacketSource("avc");
  output.addVideoTrack(video, { frameRate: fps });
  const audio = sound
    ? new AudioBufferSource({ codec: "aac", bitrate: 160000 })
    : null;
  if (audio) output.addAudioTrack(audio);
  let writing = Promise.resolve(),
    failure: unknown;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const packet = EncodedPacket.fromEncodedChunk(chunk);
      writing = writing
        .then(() => {
          if (!perf) return video.add(packet, meta);
          const s = perf.clock();
          return video.add(packet, meta).then(() => perf!.add("mux", s));
        })
        .catch((e) => {
          failure = e;
        });
    },
    error: (e) => {
      failure = e;
    },
  });
  try {
    if (perf) perf.video = {};
    const total = perf?.clock();
    encoder.configure(config);
    await output.start();
    if (audio && sound) await audio.add(sound);
    for (let n = 0; n < count; n++) {
      signal.throwIfAborted();
      if (failure) throw failure;
      draw(n / fps);
      const timestamp = Math.round((n * 1e6) / fps);
      const make = perf?.clock();
      const frame = new VideoFrame(canvas, {
        timestamp,
        duration: Math.round(((n + 1) * 1e6) / fps) - timestamp,
      });
      perf?.add("frame", make!);
      const encodeStart = perf?.clock();
      try {
        encoder.encode(frame, { keyFrame: n % (fps * 2) === 0 });
      } finally {
        frame.close();
      }
      perf?.add("encode", encodeStart!);
      if (n % 4 === 0 || encoder.encodeQueueSize > 5) {
        const yieldStart = perf?.clock();
        await new Promise((resolve) => setTimeout(resolve, 0));
        perf?.add("yield", yieldStart!);
        const queue = perf?.clock();
        while (encoder.encodeQueueSize > 5 && !failure)
          await new Promise((resolve) => setTimeout(resolve, 4));
        perf?.add("queue", queue!);
        const drain = perf?.clock();
        await writing;
        perf?.add("drain", drain!);
        report((n + 1) / count);
      }
    }
    signal.throwIfAborted();
    const flush = perf?.clock();
    await encoder.flush();
    perf?.add("flush", flush!);
    await writing;
    if (failure) throw failure;
    signal.throwIfAborted();
    const finalize = perf?.clock();
    await output.finalize();
    perf?.add("finalize", finalize!);
    perf?.add("total", total!);
    return new Blob([target.buffer!], { type: "video/mp4" });
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}
