# Travel Wrapped playback performance

## GPU overlays · 22 December 2026

Preview and export calculate positions, collisions, animation progress and opacity on every frame. [The overlay renderer](/src/render/overlay.ts) draws labels and flags into small textures on first use. Three.js moves, scales and fades them as the camera moves. The overview panel, its text and flags, and the distance digits are cached separately. Two instanced draws handle stop markers and rings, and night lights.

The cache retains up to 8,388,608 pixels after each frame, about 32 MiB of RGBA texture data plus the canvas backing stores. A resize clears the cache. Content and style changes select new textures. On a dense frame the renderer can exceed the budget temporarily, then releases the least recently used textures.

Open `?perf=1` for the default renderer. Each frame reports texture reuses in `overlayHits`, new uploads in `overlayUploads`, their combined area in `overlayPixels`, and time in `overlay upload`. This timing includes buffer preparation and texture initialization. The normal renderer no longer reads back overlay pixels. The diagnostic `?perf=1&fullOverlay=1` draws a full canvas for visual comparisons. See the [4K60 export measurements](EXPORT_PERFORMANCE.md#gpu-overlays--22-december-2026).

## Partial overlay uploads · 22 December 2026

The previous renderer checked 128 × 128 pixel tiles around labels, markers, effects and the summary card, including their previous positions. It uploaded changed tiles and skipped comparisons for settled card tiles until their contents changed or another graphic overlapped them. A resize, night lights or dense coverage triggered a full upload.

One paired 3840 × 2160, 60 fps export on the Intel Iris Xe laptop used the same silent Madrid → Munich → Bangkok → Munich flight and the 8,320-vertex grid. The full-upload build ran first. Both MP4 files decoded to 364 frames over 6.067 seconds. FFprobe reported identical H.264 packet checksums, timestamps and durations for all 364 packets.

| Measurement                                      |  Full uploads | Partial uploads |
| ------------------------------------------------ | ------------: | --------------: |
| Download click to start of download              |      107.47 s |         96.68 s |
| Overlay pixels uploaded                          | 3,019,161,600 |     200,232,960 |
| Checking tiles                                   |             — |         26.71 s |
| Upload calls including GPU waits                 |       95.30 s |          1.14 s |
| Drawing all frames, including checks and uploads |      101.98 s |         34.88 s |
| Waiting for the encoder queue                    |       <0.01 s |         54.07 s |

This run transferred 93.4% fewer overlay pixels and saved 10.79 seconds (10.0%) overall. Drawing and encoding overlap. Faster drawing left more time waiting for the encoder queue to drain. Timings depend on the machine, theme and route.

The historical `overlay diff` timing includes canvas pixel reads.

## Shared terrain grid · 22 December 2026

Playback, paused frames, timeline seeks and exports now use a single mesh with 128 columns and 64 radial intervals. The 8,320 vertices and 16,384 triangles match the previous 540p playback grid. This reduces vertex count by 90.05% relative to the old 83,616-vertex grid. The former 360p export already used a smaller 28,556-vertex mesh. Output resolution, frame rate and elevation sources are unchanged. Expect less detail on mountain ridges.

The 1080p30 measurements on the Intel Iris Xe laptop used the same route, camera settings and overlay for each pair. The comparison build selected the two grids directly. Timings cover the download click through the start of the browser download. Each pair was measured once. Results can vary by route and device.

| Route                              | Frames | Previous grid | Shared grid | Time saved |
| ---------------------------------- | -----: | ------------: | ----------: | ---------: |
| Madrid → Munich → Bangkok → Munich |    182 |       21.73 s |     16.22 s |        25% |
| Innsbruck → Prague by road         |    141 |       20.95 s |     16.74 s |        20% |

The production build used 8,320 vertices on every frame of short H.264 exports at 360p, 720p, 1080p and 2160p. FFprobe decoded the expected 13 frames at each resolution. On the longer routes, all 20 sampled 1080p flight frames and 10 sampled 720p road frames matched the paused preview at the encoder input.

### 4K at 60 fps

The same silent Madrid → Munich → Bangkok → Munich flight took **104.35 s** with the shared grid and **112.66 s** with the previous grid. That saved **8.31 s (7.4%)** in one pair of runs on the Iris Xe laptop, shared grid first. FFprobe decoded all 364 frames in each 3840 × 2160 H.264 file and confirmed evenly spaced timestamps over 6.067 s at 60 fps. The shared grid used 8,320 vertices on every frame and produced an 84.35 MB file at an average export speed of 3.49 frames per second.

Terrain sampling and normals fell from 26.45 s to 3.50 s. Time inside WebGL calls that upload the full-screen overlay rose from 78.44 s to 93.04 s. These calls can include waits for earlier GPU work. Both grid measurements predate partial overlay uploads.

## Previous playback benchmarks

21 December 2026 · production builds

## Phase 2 results

**The two 30 fps projects now play at about 29.8 fps on the test laptop.** Median playback improved 3.2× on the 1080p flight and 3.3× on the 720p car route. The slowest 5% of intervals still include occasional missed frames. The 95th percentile dropped from 144.3 to 34.8 ms on the flight and from 133.2 to 37.8 ms on the car route.

The table reports each cumulative build. Mesh is the mean CPU time per draw for positions, elevation sampling and normals. Each entry is the median of three trials. The links include raw runs and summaries.

| Change                                                   | Flight fps | Flight mesh ms | Flight p95 ms |   Car fps | Car mesh ms | Car p95 ms |
| -------------------------------------------------------- | ---------: | -------------: | ------------: | --------: | ----------: | ---------: |
| [Fresh baseline](performance/before/)                    |       9.23 |          95.97 |         144.3 |      9.01 |       95.73 |      133.2 |
| [Lighter grid during playback](performance/motion-grid/) |      21.47 |          33.84 |          62.5 |     27.93 |       17.75 |       46.8 |
| [Direct calculation of normals](performance/normals/)    |      24.88 |          25.90 |          54.7 |     29.29 |       11.22 |       39.8 |
| [Faster elevation sampling](performance/sampling/)       |  **29.80** |       **6.74** |      **34.8** | **29.74** |    **4.02** |   **37.8** |

### Changes and trade-offs

1. During playback only, the 540p, 720p, 900p and 1080p settings use 8,320, 12,960, 20,200 and 30,012 vertices respectively. The original 83,616-vertex grid returns on pause, seek and export at these resolutions. Lower resolutions used for small exports retain their original grid as well. Grid selection follows the resolution setting and playback state. It does not change dynamically with frame time. Fine terrain features look softer in motion, especially near mountains. Compare the same Innsbruck frame [in motion](performance/sampling/moving.jpg) and [paused](performance/sampling/paused.jpg).
2. The terrain uses typed arrays to accumulate face normals in the original triangle order, preserving Float32 rounding. This reduced the normal calculation from 12.98 to 1.63 ms on the flight and 7.07 to 0.72 ms on the car route after the grid change.
3. Ring construction reuses per-row calculations and a coordinate object. The sampler skips the Mercator transform in columns without terrain tiles, reuses the current tile for adjacent texels and checks neighbors only in blend bands or across seams. This step reduced position and elevation work from 24.27 to 5.41 ms on the flight and 10.50 to 3.33 ms on the car route.

### Verification

- All 34 Vitest tests and 17 Playwright tests passed, including the cached road export. The normal buffers matched Three.js byte for byte for both index widths. At all four preview resolutions the browser test held the playhead fixed, verified the playback triangle count and checked exact pixel restoration after pausing.
- [Before and after canvas hashes](performance/sampling/terrain-pixels.json) matched for all 20 flight and 10 car samples using the saved original build. The story and road tests also checked these times against the corresponding encoder inputs.
- The Madrid → Munich → Bangkok → Munich export remained 1080 × 1920, H.264, 350 frames at 30 fps, 11.666667 seconds. FFmpeg frame hashes matched for **all 350 decoded frames**. The MP4 files differed only in 12 bytes in creation and modification timestamp fields. The 1280 × 720 car export decoded to 244 frames over 8.133333 seconds.
- These short comparisons target two projects on one Intel Iris Xe laptop. A 60 fps project, physical phones and the full matrix were not benchmarked in Phase 2. Overlay, audio, React scheduling and the camera choreography are unchanged.

### Reproduce the short comparison

Run the following on each revision, giving each build its own directory. The comparison uses headless Chromium with hardware WebGL, a visible document, a measured 60 Hz idle cadence and a 1.6 s warm-up followed by three trials of at least 6.9 s per route. The flight matches Phase 1 case 4 and the car matches case 6. This is a separate series with its own baseline because the earlier study used a headed browser and longer trials. These results exclude the closing overview.

```powershell
npm.cmd run build
node scripts/perf.mjs compare .cache/terrain-comparison
node scripts/perf-report.mjs .cache/terrain-comparison
```

## Phase 1 baseline

The remaining sections describe the original build and measurements before optimization. The initial benchmark campaign stopped at the user's request.

## Verdict

**The editor was CPU-bound on this laptop. Rebuilding the terrain and calculating its normals took 89% of the time between draws.** Across 7,447 measured intervals, the mean was 113.12 ms. Constructing the terrain rings and sampling elevations took 54.34 ms, and computing normals took 46.38 ms. GPU work averaged 10.25 ms and overlapped CPU work. On the flight, moving from 540p to 1080p increased GPU time from 4.05 to 9.94 ms, while terrain time stayed at 94.83 and 94.90 ms. That left playback at 9.87 and 9.28 fps respectively. The strongest candidate for the first optimization is the terrain update in [earth.ts](/src/render/earth.ts) and [terrain.ts](/src/render/terrain.ts). No optimization was applied.

## What was measured

- **14 complete cases** out of 16 planned, each with three runs of at least 20 seconds. The 42 runs cover 842.41 seconds of playback. All 7,447 intervals had a hardware timer result. One additional music trial is reported separately. The second effects comparison on the car route never ran.
- Windows, Intel Core i7-1165G7, Intel Iris Xe via ANGLE D3D11, Chromium 161.0.8219.4, visible tab with DevTools closed. The 60-interval idle check measured 59.99 Hz. The project frame rate was 30 fps. This is one laptop, with no phone data.
- The [manifest](performance/sample/manifest.json) records the cases, renderer and build fingerprint. The [trial summary](performance/sample/summary.json) contains individual runs and medians. The [raw data directory](performance/sample/) contains one compressed JSON file per completed trial, named by case and repeat. The [HUD screenshot](performance/sample/hud.jpg) comes from a short pilot and is excluded from all calculations.

## Why changing preview resolution has a small effect

The [mesh selection](/src/render/earth.ts) uses the smaller geometry only when the short side is **below 540 pixels**. Every selectable preview therefore uses the 416 × 201 vertex grid, or 83,616 positions and 166,400 triangles. A change in the camera basis or distance invalidates the previous shape. During motion, the CPU regenerates the positions with elevation samples and recomputes vertex normals. Halving each image dimension leaves that work intact.

- **Flight, cases 1–4.** GPU time rose monotonically as pixels quadrupled. CPU time spent uploading the overlay rose from 2.28 to 8.10 ms. Terrain time varied by only 2.40 ms across all four resolutions. The endpoint FPS difference was 0.59, about 6%. The three 540p runs ranged from 8.59 to 9.96 fps, overlapping the 1080p range of 8.79 to 9.38. The small FPS difference is within observed run variability.
- **Car, cases 5–8.** GPU time rose from 6.74 to 18.12 ms. Playback fell from 9.61 to 8.42 fps between the endpoints, but 900p was slower than 1080p. Terrain took 111.88 ms at 900p and 99.35 ms at 1080p. The data cannot attribute that CPU variation to resolution.
- **Effects, cases 4 and 13.** At 1080p on the flight the five effects raised GPU time by 9.04 ms and median FPS fell by 0.35. This GPU cost matters for a future 16.67 ms budget. It is secondary at the measured cadence.

## Hypotheses

| Proposed limit                           | Finding                                                      | Evidence                                                                                                                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JavaScript in the draw loop              | Confirmed                                                    | The two terrain operations consumed 83.8–93.6% of the frame interval across cases. Night lights peaked at 2.90 ms per draw by case median, lines at 3.46 ms and label layout at 1.24 ms.                                            |
| React on each animation tick             | Rejected as the main limit                                   | The instrument recorded 1.89 animation callbacks and 1.04 commits per draw on average. App render through commit averaged 0.69 ms. Removing even that entire cost would leave over 100 ms of terrain work.                          |
| Vsync or project cap                     | Rejected                                                     | The fastest case reached 10.15 fps, far below both the 30 fps project rate and the measured 60 Hz idle rate. No measured interval met 33.33 ms.                                                                                     |
| Fixed rendering overhead                 | Rejected as the main limit, individual switches inconclusive | Two WebGL submits averaged 6.37 ms including upload. GPU time scaled with pixels and effects. Four samples and preserved drawing buffers remained enabled. Their separate contributions were not isolated.                          |
| Allocation and garbage collection stalls | Inconclusive                                                 | All 7,447 synchronous draws exceeded 50 ms. The longest took 282.50 ms, including 262.80 ms inside the map update. Section timing includes any GC pauses. The heap and GC traces were not captured before testing stopped.          |
| Audio or other main-thread work          | Confirmed startup stall, steady-state effect inconclusive    | In one music-enabled 540p flight trial, score generation blocked for 230.6, 207.3 and 221.4 ms on three starts. Playback averaged 9.17 fps over 20.065 s, within the silent runs' range. The default muted cases were already slow. |

At 720p on the dark car route, disabling both label layers changed median FPS from 8.15 to 8.18 and layout time from 1.12 to 0.01 ms. With labels enabled, roughly 791 city projections occurred per draw including night lights, compared with 743 with labels off. About 0.21 city pills per draw reached layout at this near zoom. This sample gives little evidence about dense label collisions in other views.

## Completed measurement matrix

Flight means Madrid → Munich → Bangkok → Munich. Car means Innsbruck → Prague on the cached road geometry. Atlas, Dark and Mini refer to Cinematic Atlas, Dark Cinematic and Miniature 3D. The px column gives the short side. All timing columns are in milliseconds. Mesh is included in JS. Each column has its own median across trials, so the components need not sum to the median interval.

| ID  | Route  | Shape | Theme | Camera   |   px | FX  | City | Country | Audio |   FPS |    p50 |    p95 |     JS |   GPU |   Mesh | React | Submit |
| --- | ------ | ----- | ----- | -------- | ---: | --- | ---- | ------- | ----- | ----: | -----: | -----: | -----: | ----: | -----: | ----: | -----: |
| 1   | flight | 9:16  | Atlas | far      |  540 | off | off  | off     | off   |  9.87 |  98.40 | 139.20 |  95.65 |  4.05 |  94.83 |  0.71 |   2.82 |
| 2   | flight | 9:16  | Atlas | far      |  720 | off | off  | off     | off   |  9.88 |  99.50 | 125.20 |  94.38 |  5.39 |  93.59 |  0.63 |   4.16 |
| 3   | flight | 9:16  | Atlas | far      |  900 | off | off  | off     | off   |  9.46 | 103.30 | 135.40 |  96.81 |  7.63 |  95.99 |  0.65 |   6.12 |
| 4   | flight | 9:16  | Atlas | far      | 1080 | off | off  | off     | off   |  9.28 | 106.60 | 118.30 |  95.83 |  9.94 |  94.90 |  0.73 |   8.70 |
| 5   | car    | 16:9  | Dark  | near     |  540 | on  | on   | on      | off   |  9.61 | 104.20 | 116.80 |  98.39 |  6.74 |  92.52 |  0.57 |   2.82 |
| 6   | car    | 16:9  | Dark  | near     |  720 | on  | on   | on      | off   |  8.15 | 117.10 | 166.40 | 114.47 |  9.59 | 107.06 |  0.72 |   5.32 |
| 7   | car    | 16:9  | Dark  | near     |  900 | on  | on   | on      | off   |  7.58 | 119.60 | 173.80 | 120.44 | 13.04 | 111.88 |  0.71 |   7.40 |
| 8   | car    | 16:9  | Dark  | near     | 1080 | on  | on   | on      | off   |  8.42 | 115.70 | 152.20 | 106.80 | 18.12 |  99.35 |  0.66 |   8.98 |
| 9   | flight | 16:9  | Mini  | overview |  540 | off | on   | off     | off   | 10.15 |  96.00 | 118.50 |  92.53 |  4.09 |  91.66 |  0.75 |   3.35 |
| 10  | car    | 9:16  | Mini  | overview |  720 | off | off  | on      | off   |  7.99 | 116.80 | 172.30 | 116.48 |  6.47 | 115.36 |  0.67 |   5.55 |
| 11  | flight | 16:9  | Mini  | overview |  900 | on  | on   | off     | off   |  9.91 | 100.70 | 112.10 |  90.99 | 13.81 |  90.15 |  0.61 |   7.69 |
| 12  | car    | 9:16  | Mini  | overview | 1080 | on  | off  | on      | off   |  7.87 | 121.20 | 170.70 | 110.92 | 19.13 | 109.91 |  0.78 |  13.15 |
| 13  | flight | 9:16  | Atlas | far      | 1080 | on  | off  | off     | off   |  8.93 | 108.20 | 151.60 |  99.94 | 18.98 |  99.04 |  0.78 |   9.00 |
| 14  | car    | 16:9  | Dark  | near     |  720 | on  | off  | off     | off   |  8.18 | 122.10 | 140.70 | 114.12 |  9.58 | 108.35 |  0.71 |   5.15 |

## Where the time went

The table ranks non-overlapping measured sections by their average across the 7,447 draws. The last two columns use pooled means from all three runs in the fastest and slowest cases by median FPS. They are wall times in ms per draw. Chrome function self times were not collected.

| Rank | Section                                  |   All | Fastest, case 9 | Slowest, case 7 |
| ---: | ---------------------------------------- | ----: | --------------: | --------------: |
|    1 | Terrain positions and elevation sampling | 54.34 |           50.68 |           60.28 |
|    2 | Compute vertex normals                   | 46.38 |           42.45 |           47.37 |
|    3 | Upload overlay canvas                    |  5.72 |            2.90 |            6.23 |
|    4 | Build route lines                        |  1.16 |            0.29 |            3.41 |
|    5 | Night lights and canvas clear            |  0.79 |            0.02 |            2.76 |
|    6 | React render through commit              |  0.69 |            0.75 |            0.69 |
|    7 | Terrain render submission                |  0.33 |            0.29 |            0.41 |
|    8 | Scene submission excluding upload        |  0.31 |            0.17 |            0.50 |
|    9 | Label layout                             |  0.30 |            0.01 |            1.20 |
|   10 | Story overlay                            |  0.21 |            0.24 |            0.18 |

Across cases the renderer recorded 6.0–30.6 calls, 167,142–196,776 triangles and 10 textures per draw by median run average. The next two longest synchronous draws after the 282.50 ms outlier were 275.90 ms and 261.50 ms. Their map updates alone took 244.40 and 232.70 ms. See [case 12, trial 1](performance/sample/12-1.json.gz), [case 8, trial 2](performance/sample/8-2.json.gz) and [case 7, trial 2](performance/sample/7-2.json.gz). These measurements identify long stretches of synchronous work inside browser tasks. They cannot establish the complete duration or call stack of each task.

## Ranked candidates for Phase 2

These are planning estimates. No before-and-after measurements exist yet. Each estimate states its assumption. Gains for overlapping changes cannot be added.

| Rank | Candidate                                                                                                    | Potential saving                                                                                                          | Effort | Visual risk                                                                                 |
| ---: | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------- |
|    1 | Specialize the indexed terrain normal calculation while preserving triangle order and rounding               | 23 ms per draw if the measured 46.38 ms halves                                                                            | M      | Medium, lighting and seams                                                                  |
|    2 | Reduce repeated coordinate conversion and tile lookups in the ring loop while preserving exact interpolation | 14–27 ms per draw for a 25–50% reduction in 54.34 ms                                                                      | L      | Medium, elevation and coastlines                                                            |
|    3 | Evaluate a smaller moving-preview mesh if exact-path improvements fall short                                 | About 66 ms per draw if both terrain sections scale linearly with the smaller grid's vertex count. Overlaps ranks 1 and 2 | M      | High, silhouettes and ground alignment. Requires visual checks and the original export path |
|    4 | Avoid full overlay transfers where pixels are unchanged                                                      | 2.9 ms per draw if half the 5.72 ms transfer cost can be avoided                                                          | M      | Medium, stale labels or trails                                                              |
|    5 | Reduce road-line reconstruction and cull night-light candidates earlier                                      | About 3.1 ms in case 7 if both costs halve                                                                                | M      | Medium, road bends and disappearing lights                                                  |
|    6 | Reuse the generated score for the same duration and volume                                                   | About 221 ms on a repeated start in the single audio trial, zero per steady frame                                         | S      | Low, invalidate on sound changes                                                            |

The sampled average leaves about 12.4 ms per interval after subtracting both terrain sections. Achieving 30 fps would leave roughly 20.9 ms for the terrain, an approximately 79% reduction if other costs stay constant. A distinct 60 fps preview would also require a 60 fps project or different preview sampling. This study cannot establish either target on other devices. The first comparison should preserve exported pixels, frame count and duration and use the same cases. A change to React scheduling or a label grid is unlikely to recover the required time on its own.

## Export and verification limits

The original production build passed the offline flight story test before instrumentation. The 1080 × 1920 H.264 file decoded to 350 frames at 30 fps over 11.666667 seconds. All 20 sampled preview frames matched the corresponding encoder inputs. This is a baseline only.

Testing stopped after 43 saved trials, including [one music trial](performance/sample/15-1.json.gz). The browser closed during a subsequent trial. There are no Chrome CPU traces, heap allocation rates, GC pause measurements, export stage timings, throughput or 60-second export estimate. The instrumented production build succeeded. Post-instrumentation export parity, Vitest, the full Playwright suite, and the runner's profiling and export modes remain unverified. The full factorial sweep was intentionally deferred. The benchmark includes instrumentation overhead and no separate run quantified it. No Phase 2 change was made.

## How to reproduce the measurements

Build with hidden source maps for readable CPU profiles. The browser uses the production assets from `dist` on a local Vite preview server. In PowerShell, run these commands from the repository root.

```powershell
$env:PERF_MAP = "1"
npm.cmd run build
node scripts/perf.mjs sample .cache/my-sample
node scripts/perf.mjs profile .cache/my-sample
node scripts/perf.mjs export .cache/my-sample
node scripts/perf-report.mjs .cache/my-sample
```

The saved sample can be resumed with `node scripts/perf.mjs sample performance/sample` when the build and environment match the manifest. The profile command selects the fastest and slowest completed configurations after all scheduled cases finish. For the full matrix, use the same build and a separate output directory.

```powershell
node scripts/perf.mjs full .cache/my-matrix
node scripts/perf-report.mjs .cache/my-matrix
```

- Leave the headed Chromium tab visible, the screen awake and DevTools closed. The runner uses port 4198 and an isolated browser context with service workers blocked. All assets and routes are local. Each case is loaded through the normal project restore path, then driven with the editor timeline and Play button.
- Stop with Ctrl+C and repeat the same command to resume. Each complete trial is saved with an atomic rename. Interrupted trials restart, and a mismatched build, machine or case list requires a fresh directory. The report command validates the duration, phase, visibility and interval sums, then writes `matrix.md` and `summary.json` for cases with three complete trials. The 1,152-case sweep takes at least 19 h 12 min plus warm-up, seeks and reloads. The extra audio control belongs to the sample.
- The [car fixture](scripts/inn-prague.json.gz) contains only the 7,468 coordinate pairs returned by the existing road sample. Source data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL, routed by OSRM via routing.openstreetmap.de. The flight uses the same airport coordinates as the story test.
- For manual inspection, open the editor with `?perf=1`. The HUD is outside the canvas. It updates twice per second during drawing, using the last 120 draws. It includes idle gaps when scrubbing manually. The benchmark discards the first draw after each seek. FPS is the reciprocal of the mean interval and the FPS p95 uses instantaneous rates. The p95 interval is the useful tail measure for stutter.
- `?perf=1&finish=1` allows a synchronous estimate **only** when timer queries are unavailable. That mode waits on `gl.finish()` around both passes and includes CPU submission. It can distort playback. Without this opt-in, unsupported GPUs show a missing value. Disjoint samples are discarded.

### Timing definitions

The project uses 30 fps and the normal 1× playback speed. Camera settings are 2.2× for near and 0.3× for far. These are the editor limits. The camera still follows the route. Overview plays the actual closing sequence at the default 0.6× zoom. The near and far measurements include takeoff, travel and transitions up to the overview. A 1.6 s warm-up precedes three trials per case. Because each sequence is shorter than 20 s, the runner joins draw intervals from repeated playbacks of the same phase. No pause, seek or first-frame delay counts toward the 20 s. Startup audio synthesis is timed separately.

Each case reports the median of three trial results for each column. Each trial uses the number of intervals divided by their total duration for FPS, nearest-rank p50 and p95 of draw-start intervals, and arithmetic means for section times. A draw-start interval measures the editor's canvas update cadence. It cannot prove the OS presented every frame. JS is the wall time in `studio.draw` outside the two `renderer.render` calls, including Canvas 2D calls and any pauses. React is elapsed time from entering App to a final child layout effect accumulated between draws. This includes reconciliation, commit and possible scheduling delays. It is an upper bound on render work in this production build.

Mesh includes ring construction with bulk coordinate conversion and height sampling, plus normal calculation. Timing each individual vertex would add over 83,000 probes per moving frame. Isolated calls to `surface()` for lines, vehicles, labels and lights remain in those sections. Overlay upload measures the WebGL texture call whose source is the overlay canvas. It is nested in scene submission. GPU is asynchronous elapsed time around both passes and can include command gaps. CPU and GPU times overlap. Calls and triangles are summed across both renders and textures are the live renderer count. Projected cities count projection operations for lights and city labels, including repeated cities. Labels count on-screen city pills laid out before overlap rejection.

The five grouped effects use AO 0.30, bloom 0.20, tilt 0.54, depth focus 0.38 and vignette 0.25 when enabled and zero otherwise. The rest of each theme is retained, including Dark's lights. City and country settings are recorded independently. The editor suppresses both label layers during the overview, so those toggles in overview rows do not measure layout work. The sample supports matched comparisons within a sweep. Theme, aspect, route and zoom vary together across sweeps, so differences between sweeps cannot be assigned to any one of them.
