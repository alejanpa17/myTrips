# Travel Wrapped video export analysis

## Offscreen export · 22 December 2026

The export dialog starts the H.264 capability check as soon as the settings are available. Download awaits the same check. Changing resolution or frame rate starts a new check. The first call took 1.21 s in a separate startup trace, so opening the dialog and immediately starting the download can still incur part of this wait.

The [studio](/src/render/studio.ts) hides the preview and draws the prepared scene with a dedicated Three.js renderer on an OffscreenCanvas. The export runs on the main thread. The second WebGL context has its own GPU resources and needs an initial upload. The first draw took 340 ms in the offscreen run and 5.5 ms on repeat. The app shrinks the export drawing buffer between runs and disposes both renderers when the studio closes. Devices that cannot create the second context use the hidden preview canvas.

One first export and one repeat per build used the silent Madrid → Munich → Bangkok → Munich flight, 16:9 Cinematic Atlas, 3840 × 2160 at 60 fps, Fast anti-aliasing, Chromium 161 and Intel Iris Xe. Each measurement starts at the Download MP4 click and ends when the browser starts downloading. The dialog was open long enough for the new capability check to finish before the click.

| Measurement                                | Visible preview | Offscreen export |
| ------------------------------------------ | --------------: | ---------------: |
| First export                               |         21.17 s |          20.24 s |
| Repeat export                              |         20.65 s |          18.26 s |
| First export waiting for encoder capacity  |         17.54 s |          17.05 s |
| Repeat export waiting for encoder capacity |         17.94 s |          16.03 s |

FFprobe found matching H.264 payloads, timestamps and durations for all 364 video packets across the four files. The first export saved 0.93 s after the click, and the repeat saved 2.39 s. These results include the earlier capability check and normal run-to-run variation. The encoder queue still accounts for most elapsed time. The app retains quality mode and Mediabunny's standard queue limit.

## GPU overlays · 22 December 2026

The [cached GPU renderer](PERFORMANCE.md#gpu-overlays--22-december-2026) cut average export time by **6.5%** across two pairs of full exports. Both builds used CanvasSource, Fast anti-aliasing, Cinematic Atlas, 16:9 and the same silent Madrid → Munich → Bangkok → Munich route. Chromium 161 ran on the Intel i7-1165G7 / Iris Xe laptop. The tiled build ran first in pair one and second in pair two. Machine performance varied between sessions, so the comparisons use fresh baselines.

| 364 frames at 3840 × 2160, 60 fps             | Tiled canvas | GPU overlays |
| --------------------------------------------- | -----------: | -----------: |
| Download click to start of download, pair one |      23.07 s |      21.66 s |
| Download click to start of download, pair two |      26.40 s |      24.59 s |
| Mean time in draw calls, including waits      |      11.37 s |       2.34 s |
| Mean time comparing overlay pixels            |       8.61 s |          0 s |
| Mean time in CanvasSource.add                 |      12.03 s |      19.31 s |
| Overlay pixels uploaded per export            |  200,232,960 |    5,334,440 |

Each GPU run uploaded 35 textures and reused them 3,135 times. Of the 364 frames, 343 required no texture uploads for the overlay. Drawing and encoding overlap. The longer wait inside CanvasSource includes capture, submission and waiting for earlier work to finish.

All four H.264 files decoded to 364 frames over 6.067 seconds. For the first pair, mean decoded SSIM was 0.9945 and the minimum was 0.9899. Texture filtering, grouped fades, marker shadows and overlapping night lights can change individual pixels. This route used the daytime theme.

## CanvasSource · 22 December 2026

The [exporter](/src/export/export.ts) now awaits Mediabunny `CanvasSource.add(n / fps, 1 / fps)` after drawing each frame. CanvasSource manages frame lifetimes, WebCodecs backpressure and packet writes. The app still selects the H.264 profile, target bitrate, quality mode and two-second keyframe interval. It cancels unfinished output when rendering stops or fails. The optional AAC track closes after receiving the soundtrack.

The performance monitor records `canvasAdd` for the combined capture, encoding submission and backpressure time. `finalize` includes the encoder flush and MP4 finalization. The earlier separate queue and mux timings below describe the previous implementation.

On the Iris Xe laptop, three trials each of a 48-frame 4K60 Fast-mode flight segment gave median times of 10.03 s for the manual loop and 9.38 s for CanvasSource. The ranges overlapped. A separate check exported the entire silent Madrid → Munich → Bangkok → Munich flight, using the manual loop first.

| 364 frames at 3840 × 2160, 60 fps   | Manual loop | CanvasSource |
| ----------------------------------- | ----------: | -----------: |
| Download click to start of download |     67.61 s |      68.83 s |
| Drawing all frames                  |     33.94 s |      35.64 s |
| Output size                         |    84.70 MB |     84.69 MB |

Both files decoded to 364 frames over 6.067 s. Timestamps, durations and keyframe positions matched. Of the 364 H.264 packets, 242 had identical payloads. Mean decoded SSIM was 0.9976 and the minimum was 0.9910. This pair showed no overall speedup. The change simplifies the export loop while keeping the same timing and format.

The CanvasSource comparison above used the [8,320-vertex mesh](PERFORMANCE.md#shared-terrain-grid--22-december-2026) and [partial overlay uploads](PERFORMANCE.md#partial-overlay-uploads--22-december-2026). The study below describes earlier renderers and experimental options.

## 4K60 encoder investigation · 22 December 2026

The [364-frame partial overlay export](PERFORMANCE.md#partial-overlay-uploads--22-december-2026) took 96.68 s. Its export loop spent 54.07 s waiting for WebCodecs to accept more frames. This measures backpressure across the pipeline. Rendering, frame preparation and compression can all be in flight during that wait. The MP4 writer took 0.052 s in packet writes and 0.088 s in finalization.

A separate Chromium media trace of a 26-frame export confirmed hardware acceleration on this laptop. The video accelerator initialized with `required_encoder_type: hardware`, 3840 × 2160 NV12 input, H.264 High, 60 fps and a target of 119,439,360 bits/s. It returned all 26 bitstreams. Forcing a hardware preference would duplicate the path observed here.

### Isolating the work

An isolated production build used the Madrid → Munich → Bangkok → Munich flight, Cinematic Atlas, 16:9, no music and the partial overlay renderer on the i7-1165G7 / Iris Xe laptop in Chromium 161.0.8219.4. After an eight-frame warm-up, each trial sampled frames 24–71 at 60 fps, starting at 0.40 s. All timings below include a final one-pixel WebGL read to wait for submitted rendering to complete. They exclude app startup, the export dialog and saving the file.

| Work on the same 48 frames                               |             Seconds |
| -------------------------------------------------------- | ------------------: |
| Draw only, without creating video frames                 |                7.11 |
| Draw and retain the video frames                         |          7.39, 8.16 |
| Encode retained frames and finalize MP4, default quality |    5.19, 4.16, 3.05 |
| Draw and encode together, default settings               | 11.36, 12.61, 13.47 |

Retained frames are a diagnostic control. Keeping a full 4K trip in memory would be expensive. The first replay in each session was slower, including when the order of quality and realtime modes was reversed. Avoid adding stage totals or treating the fastest replay as a forecast for the full export.

### Alternatives tested

| One change to the combined loop                  |      Seconds | Observation                                            |
| ------------------------------------------------ | -----------: | ------------------------------------------------------ |
| Wait for `dequeue` instead of polling every 4 ms |        13.17 | No observed gain                                       |
| Raise pending request threshold from 5 to 12     |        11.06 | Final flush took 1.58 s versus 1.10–1.27 s in controls |
| Use realtime latency mode                        |        12.38 | Within default run variation                           |
| Lower target bitrate to 40 Mbps                  | 10.92, 13.44 | 3.73 MB versus 9.57 MB, with a different video stream  |

The default, queue and latency trials produced 48 packets with identical encoded payloads and timestamps in the first session. The examples are short and timings varied between sessions. Keep quality mode and the bounded queue. Choose a lower bitrate for file size only after checking image quality.

### Rendering load and encoder throughput

The [WebGL renderer](/src/render/studio.ts) requests antialiasing when creating its context. Chromium reported four samples per pixel on this laptop. An isolated browser override requested zero samples, leaving the renderer settings in the app unchanged.

| 48-frame measurement                                 |       4× MSAA |      No MSAA |
| ---------------------------------------------------- | ------------: | -----------: |
| Rendering only                                       |        7.11 s |       5.69 s |
| Rendering and encoding                               | 11.36–13.47 s | 9.04–10.57 s |
| GPU timer across both rendering passes during export |   6.76–8.36 s |  4.62–5.38 s |
| Time waiting for the encoder queue                   |   7.68–9.56 s |  5.22–6.58 s |

Reducing rendering work also reduced the queue wait with the same encoder settings. These measurements overlap. The trace cannot separate every GPU driver wait, color conversion or hardware encoding operation.

The full 364-frame flight took **69.25 s without MSAA**, compared with **96.68 s** in the earlier partial-overlay run with 4× MSAA. Both files decoded at 3840 × 2160 and 60 fps over 6.067 seconds. The GPU timer fell from 53.51 s to 31.55 s and queue wait fell from 54.07 s to 30.52 s. The 28.4% reduction in elapsed time is one comparison on this laptop.

Across all 364 decoded frames FFmpeg reported mean SSIM of 0.9958 and a minimum of 0.9907. At 1.03 seconds the aircraft silhouette and route line showed more stair-stepping without MSAA. The [anti-aliasing setting](README.md#anti-aliasing) now offers this tradeoff as **Fast**. **High quality** remains the default. The browser determines the sample count when antialiasing is enabled.

Selecting **Fast** in the production export dialog switched the WebGL sample count from four to zero on the test laptop. The globe took 3.19 s to reload before download. The subsequent 4K60 export took 65.91 s. FFprobe decoded 364 frames, and all H.264 packet checksums, timestamps and durations matched the earlier no-MSAA experiment.

## Earlier export study

22 December 2026 · Commit `c81fa6a` · Local measurements on an Intel Core i7-1165G7 with Iris Xe graphics and Chromium 161.0.8219.4

## What to improve first

**Start with the terrain grid and the overlay that carries labels, flags and the closing card.** On a representative 1080p flight export, the app spent 4.33 seconds building terrain and 2.20 seconds inside the overlay texture upload. Together those operations accounted for about 91% of the 7.20 seconds from clicking Download MP4 to the browser starting the download.

Keep the current full-detail renderer available. The first release candidate should offer an optional faster export at the same resolution and frame rate. Test the overlay change separately, especially for moving text. Recheck queue waits after each change because the bottleneck shifts as rendering gets faster.

## Results with the current motion defaults

The flight was Madrid → Munich → Bangkok → Munich. A default export contains 182 frames over 6.07 seconds. The road test used the cached Innsbruck → Prague track, 141 frames over 4.70 seconds. Both used Cinematic Atlas at 16:9 with music off.

### Session A · Terrain detail and settings available today

| Flight export              | Wall time in seconds | Median or single run | Time saved vs full 1080p30 |
| -------------------------- | -------------------- | -------------------: | -------------------------: |
| 1080p30, full grid         | 6.81, 7.80, 7.20     |               7.20 s |                          — |
| 1080p30, intermediate grid | 6.52, 6.51, 5.86     |               6.51 s |                        10% |
| 1080p30, playback grid     | 6.29, 5.25, 5.14     |               5.25 s |                        27% |
| 720p30, full grid          | 4.92                 |               4.92 s |                        32% |
| 1080p24, full grid         | 5.37                 |               5.37 s |                        25% |
| 1080p24, playback grid     | 4.10                 |               4.10 s |                        43% |

Users can choose **720p30** for a quick review or **1080p24** to keep the pixel dimensions. The latter creates 146 frames instead of 182 and changes motion smoothness. The single runs are directional. The two lighter grids were experiments in a separate build.

[The grid selector](/src/render/earth.ts#L218) uses 83,616 vertices for normal exports at 720p, 1080p and 2160p. The experiments used 51,520 and 30,012 vertices. The latter matches 1080p playback. [The terrain loop](/src/render/terrain.ts#L236) converts every vertex to latitude and longitude and samples its height, then [the normal calculation](/src/render/terrain.ts#L171) processes the triangles. The current cache skips work when the mesh and camera parameters match, which rarely happens while the camera moves.

On the road test, the 30,012-vertex grid saved only **7%** (7.51 → 6.97 s). Terrain work fell from 3.18 to 1.52 s, but the overlay upload and other WebGL calls took longer. For close-ups, favor full detail until mountain outlines, vehicles and routes have been checked for clipping. Reducing the number of vertices changes the surface even at identical output resolution.

### Session B · Uploading labels and flags

[The studio](/src/render/studio.ts#L117) requests a 2D context with `willReadFrequently: true`, redraws the overlay and marks its full-size texture for upload on each frame. The [HTML canvas standard](https://html.spec.whatwg.org/multipage/canvas.html#concept-canvas-will-read-frequently) describes this flag as a readback optimization. The alternative used a second canvas at the same resolution with the flag set to false. The browser chose the rendering backend. Both paths drew the same content.

The same laptop and Chromium build ran much slower in this session. The reason is unknown. Use each session's own control. The percentages below cannot be added to the terrain gains above.

| 1080p30 flight                     | Three runs in seconds |  Median | Time saved | Median overlay upload | Median encoder queue wait |
| ---------------------------------- | --------------------- | ------: | ---------: | --------------------: | ------------------------: |
| Full grid, current overlay         | 22.71, 19.86, 20.22   | 20.22 s |          — |                5.82 s |                  <0.001 s |
| Full grid, alternative overlay     | 17.84, 15.72, 18.10   | 17.84 s |        12% |                0.18 s |                  <0.001 s |
| Playback grid, alternative overlay | 16.19, 16.76, 15.04   | 16.19 s |        20% |                0.21 s |                    6.81 s |

This explains why the upload improvement did not translate directly into the same saving in wall time. Frames reached the encoder faster, and the combined version regularly waited for the pending queue to fall to five requests. Profiling only the drawing calls would have exaggerated the end-to-end benefit.

On the road test in session B the current path took 22.82 s, the overlay change alone took 20.36 s and both changes together took 19.94 s. The combined run spent 13.48 s waiting for the queue. These are single runs. Adding the lighter terrain to the overlay experiment saved only another 0.42 s on this route.

## What changed in the picture

FFmpeg decoded the 1080p30 MP4s and compared corresponding frames using structural similarity (SSIM). The table shows the mean and worst frame for one comparison per variant. A score of 1 indicates a match at the reported precision. The scores include compression effects.

| Comparison with current output           | Flight mean | Flight minimum | Road mean | Road minimum |
| ---------------------------------------- | ----------: | -------------: | --------: | -----------: |
| Intermediate terrain                     |      0.9896 |         0.9827 |         — |            — |
| Playback terrain                         |      0.9891 |         0.9821 |    0.9742 |       0.9494 |
| Alternative overlay                      |      0.9928 |         0.9869 |    0.9851 |       0.9555 |
| Playback terrain and alternative overlay |      0.9889 |         0.9822 |    0.9740 |       0.9493 |

Two baseline flight exports in each session matched on all 182 frames. The first and second alternative-overlay exports differed on 180 frames (mean 0.9947). The second and third matched. That warrants comparing the canvas _before_ encoding to isolate rasterization from compression. In the inspected road frame near Prague, the lighter grid softened the Alpine ridges. The inspected flight frame near Munich kept its label and route legible. These spot checks do not prove temporal stability.

## Recommended implementation order

1. **Offer Fast and Full detail at export.** This is the smallest change with a measured gain. Keep Full detail as the default. Start Fast at the existing 1080p playback grid for flights. Keep the full grid on road routes initially. Test a separate 720p budget before using its much smaller playback grid. Select the grid by export preset, independently of whether the editor is playing. Show the selected quality in the preview before download, then restore the normal editor render. A change to the preview resolution setting alone has no effect on export resolution.
2. **Reduce overlay upload cost without sacrificing repeatability.** Test the alternative canvas on both paused preview and export. Compare uncompressed frames across repeated seeks and sequential renders. If text differs, keep the current raster path and prototype uploading only the rectangles that changed, including the previous positions of moving labels. Use full updates when effects such as night lights cover the screen. This second approach has not been timed.
3. **For full-quality speed, overlap terrain computation with drawing.** Prototype a worker preparing the next frame's positions and normals while the current frame renders. Preserve sampling order and Float32 rounding. Keep a bounded pair of reusable buffers and discard pending work on cancellation. In session A's median baseline, sampling took 3.48 s and normals 0.85 s. Only the portion that can run in parallel would save time. Check worker transfer overhead and CPU contention before shipping.
4. **Revisit encoder scheduling once the renderer is faster.** Compare queue waits, GPU times and total elapsed time. Test waking on queue changes instead of polling every 4 ms and throttling progress updates by elapsed time. Keep a queue limit, cancellation and error handling. Waiting may reflect actual throughput limits, so removing sleeps alone cannot recover the whole wait. In session A's median baseline, explicit queue waits were under 1 ms, cooperative yields took 243 ms and MP4 finalization took 6 ms. Changing the muxer or raising queue depth is a low priority.

For release validation, use the same timed route for each comparison. Test a close mountain road, a wide flight, country labels, light and dark themes, portrait and landscape, music and a longer 4K case. Check decoded frame count, duration and audio sync. Require unchanged full-detail preview and encoder input pixels. Inspect moving roads, mountain edges, flags and fading labels in Fast mode. Report time saved against an interleaved full-detail run on each device.

## How to read the measurements

The study used a separate Vite production build, Playwright Chromium, local data and the existing [performance monitor](/src/perf/perf.ts). Timings span the Download MP4 click through the programmatic download click. They include rendering, encoding and MP4 finalization. They exclude app startup, route preparation and writing the file to disk. One warm-up export was excluded per session. Flight variants rotated order across three passes. The collector checked frame counts, timestamps and page visibility.

The WebGL timer and CPU measurements overlap. An upload call can include waiting for prior GPU work. Its measured duration does not establish that all of that time went into copying pixels. Encoder submission also overlaps other work. The queue timer measures explicit waiting in [the export loop](/src/export/export.ts#L107). [WebCodecs queue size](https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder/encodeQueueSize) counts pending requests. Browser acceleration was available, but the actual H.264 backend was not independently confirmed.

These are short, silent exports on one machine. The tests do not establish throughput for 4K, 60 fps, long projects, music, mobile devices or other browsers. The historical [playback study](PERFORMANCE.md) used different motion defaults and a 350-frame flight workload.
