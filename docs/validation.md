# Validation record

## 22 December 2026 · Current baseline

The production build passed 50 unit tests and 27 Playwright tests on Windows. The [source reorganization](/docs/refactor-log.md#step-3--source-folders-and-imports) preserved the frame counts, durations, timestamps and 1,823 encoded video packet hashes across 17 regenerated MP4s. The [offline story test](/tests/story.spec.ts) compared preview and encoder input at 20 points in the portrait Madrid → Munich → Bangkok → Munich film. All matched. The film contained 182 frames at 30 fps (6.067 seconds).

The records below use the defaults from each test date. Changing motion settings changes the expected frame count. Generated media and project files stay in the local `samples/` directory.

## Reproduce

Run `npm ci`, `npx playwright install chromium` and `npm run check`. The latter runs formatting checks, lint, unit tests, TypeScript, Vite, service worker generation and Playwright. Run `npm run showcase`, `npm run showcase -- --portrait` and `npm run showcase -- --uhd` to recreate the Atlantic files. See [the README](/README.md) for user controls, optional services and limits.

## 21 December 2026 · Project files and frame timing

Tested 21 December 2026 on Windows with the production build in Chromium. All 30 Vitest cases and nine targeted browser tests passed. The portrait film, contact sheet, JSON project and text project cover Madrid → Munich → Bangkok → Munich. Generated files stay local in `samples/`.

FFprobe read all 350 H.264 frames at 1080 × 1920 and 30 fps. The MP4 duration of 11.666667 seconds agrees with the player display of 00:11.667. FFmpeg decoded the complete video. All 20 sampled preview images matched the corresponding WebCodecs inputs before compression, including 0.4 and 0.5 seconds during the first moving fade.

The chapter buttons start on frames 0, 11, 57, 71, 131, 145 and 206. The overview runs through frame 349. Tests checked the seven widths, clicking each phase, single-frame seeking and the end time. The timeline tests check every frame in a two-leg film at 24, 30 and 60 fps with and without an intro.

At 0.3 zoom the horizon remained intact in landscape and portrait. The white aircraft remained distinct on Minimal Light and in a Greenland satellite view with animated clouds. Returning to the same time reproduced the same pixels. The offline test used a 390 × 844 Chromium viewport. JSON, text with settings, GeoJSON, GPX and KML downloads restored the same project and duration. A newer file version displayed an error. Reset restored the new defaults, and a reload retained the saved name, orange paint, enabled contrails, 0.65 zoom and 0.5 second fade.

## 21 December 2026 · Faster travel and landing labels

Tested 21 December 2026 on Windows in Chromium against the production build. Generated media stays local in `samples/`. These runs replace the earlier files with the same names.

The Madrid → Munich → Bangkok → Munich film is 1080 × 1920 H.264 at 30 fps. FFprobe counted 350 frames and measured 11.666667 seconds. FFmpeg decoded the full MP4. All 20 sampled frames matched the preview pixel for pixel at the WebCodecs input, before lossy encoding.

| Leg              |  Travel | Landing | Distance text |
| ---------------- | ------: | ------: | ------------: |
| Madrid → Munich  | 1.534 s | 1.884 s |     +1,496 km |
| Munich → Bangkok | 2.028 s | 4.361 s |     +8,800 km |
| Bangkok → Munich | 2.028 s | 6.839 s |     +8,800 km |

This build used speed 4.5 with a 1-second minimum and 7-second maximum. The two gaps take 0.45 seconds each. The 0.5 second fade starts with movement. The overview shows 19,096 km. The flight back retraces the dimmer completed trail.

All 25 Vitest cases passed, including duration limits, road speed through corners, arrival timing, the departure fade, anchored label placement and miles. The browser test in `tests/motion.spec.ts` measured the flag and city pill above the Munich dot and the unboxed distance below it, checked Minimal Light colors and opacity, and verified saved settings after reload. The export test in `tests/story.spec.ts` compares the frames and checks the MP4 stream.

The Innsbruck → Prague car export also passed. FFprobe counted 244 H.264 frames at 1280 × 720, 30 fps and 8.133333 seconds. All 10 sampled road frames matched before compression. In total six targeted browser tests passed, including offline editing, imported tracks and direct-path export.

## 21 December 2026 · Continuous camera motion

Tested 21 December 2026 on Windows with the production build in Chromium. The MP4 files and contact sheets are local outputs in `samples/`.

| Film                               | H.264 at 30 fps | Decoded frames |    Duration | Preview samples |
| ---------------------------------- | --------------- | -------------: | ----------: | --------------: |
| Madrid → Munich → Bangkok → Munich | 1080 × 1920     |          1,036 | 34.533333 s |       15 frames |
| Innsbruck → Prague by car          | 1280 × 720      |            646 | 21.533333 s |       10 frames |

The two intermediate landings start the next leg after 0.6 seconds. Each outgoing vehicle fades over 0.4 seconds. The distance card and first-visit highlights run while the next vehicle moves. The three cards show 1,496 km, 8,800 km and 8,800 km. Munich counts once in the summary.

The road sample uses 7,468 points returned by the [FOSSGIS routing service](https://routing.openstreetmap.de/about.html) for the Innsbruck and Prague city centers. The film measures 548 km along the spherical path. Routing uses OSRM and [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The test saves the response locally, populates the app cache and reloads offline before rendering. To reproduce it, follow [the sample instructions](/README.md#test-and-generate-samples).

Both exports were checked with FFprobe and decoded with FFmpeg. Each preview canvas was compared at matching resolution and time against the image passed to WebCodecs. An initial mismatch in the flag pixels was resolved by decoding the atlas to an ImageBitmap and keeping the overlay on a consistent rasterization path. All 25 sampled frames matched exactly before H.264 compression. The contact sheets show frames decoded from the finished videos.

All 22 Vitest tests and nine targeted Playwright tests passed. Vitest covers camera tracking, approach timing for near and far stops, mixed vehicle transitions, constant-distance road sampling, smoothed turns, route caching, backoff and track priority. Browser checks cover appearance before first paint, persistence, changes to the system preference, color contrast, unchanged film pixels, automatic routing after consent, offline reload, repeated exports, simulated provider failure and an offline direct-path export.

## 19–20 December 2026 · Trip highlights and overview

Tested 19–20 December 2026. The 21 December camera tests reused the Madrid filenames. The older timings and marker behavior below describe the previous build.

| Check                 | Evidence                                                                                                                                                                                       |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Visual review         | [Five scale comparisons](/docs/research.md#visual-audit) cover Brazil, Scandinavia, the Baltics, Mestia and the closing globe. Fine mountain detail is still softer than the reference.        |
| Departure and arrival | The 3.4, 14.9 and 28.7 second samples show the two active stops before each takeoff. Repeated Munich visits use one pin.                                                                       |
| Vehicle transitions   | The timeline test checks three independent spawns and the fade after each landing. A separate mixed-mode test switches from plane to car to plane.                                             |
| Leg distance          | The cards count to 1,496 km, 8,800 km and 8,800 km. Settings also produced 930 mi, 5,468 mi and 5,468 mi, totaling 11,866 mi.                                                                  |
| First visits          | The timeline scan found ES, DE and TH once each. The 39 second frame shows the return to Munich with only the distance card.                                                                   |
| Overview              | At 47 seconds the globe shows the highlighted countries and routes. The card shows 3 countries, 3 legs, 3 unique stops including Madrid and 19,096 km. The outward and return routes coincide. |
| Preview and export    | At equal resolution all 15 sampled preview canvases matched the export canvases pixel for pixel at the WebCodecs input. H.264 compression changes decoded pixels.                              |
| Media                 | FFprobe counted 1,438 H.264 frames at 1080 × 1920 and 30 fps. The file lasts 47.933333 seconds. FFmpeg decoded it fully without errors.                                                        |
| Automated checks      | All 15 Vitest cases passed. The browser test in `tests/story.spec.ts` exports offline and verifies both units, the video stream and frame equality.                                            |

The comparison times in seconds are 1, 3.4, 6, 10.7, 11.4, 14.9, 19, 24.5, 25.3, 28.7, 33, 38.2, 39, 42 and 47. The last two seconds keep the stats fixed while the globe turns slowly.

Offline checks at 47 seconds covered landscape, square, 4:5 and portrait. All four views kept the card clear of the globe. Raising the country hold by 0.1 seconds extended this three-country film by 0.3 seconds. Undo restored the previous duration.

## 19–21 December 2026 · Earlier test coverage

- Twenty-five unit tests cover geodesics, the date line, poles, antipodes, repeated stops, arc-length interpolation, exact endpoint elevation, spline endpoints, retaining turns, terrain grid interpolation, aliases, track reversal, unit conversion, country detection from bundled polygons, the leg state machine and camera continuity.
- Playwright tests cover a 365-stop editable itinerary, deliberate service failures, project switching, bulk input, undo and redo, offline reload, map clicks, GPX, all 13 transport modes, repeatable canvas pixels after seeking, mobile viewport layout, mountain regions, a simulated OSRM service and video exports. The simulated router receives one coordinate pair after consent. Two downloads, an offline reload and a reconnect leave the request count at one. No requests to real geocoders or public OSRM demo servers are necessary.
- Run `npx playwright test tests/evenes.spec.ts` after building to exercise Evenes → Madrid → Munich. The tests enter EVE, MAD and MUC offline, check both flights and their combined 4,836 km, advance the preview to Madrid, then export the entire trip and count the decoded frames.
- At the time, the local directory had 34,296 city and 12,000 airport records. See [search coverage](/docs/research.md#transfer-and-caching) for the expanded dataset. The browser test for a 365-stop year uses repeated airport codes. It seeks to the final leg, reverses and reloads. Full-duration encoding of that itinerary was not attempted.
- A local deployment check served the build from `/myTrips/`, waited for service worker activation, disabled network access and reloaded. It found 372 cached assets, four demo stops and an enabled export control, with no requests outside the application path.
- The first vertical slice used a two-stop map, animated plane and browser H.264 export. FFprobe reported 640×360, 24 fps, 60 frames and 2.5 seconds before the editor and other vehicles were added.

## 19–20 December 2026 · Browser exports with story sequences

| File in samples/                  | Dimensions | Frame rate | Frames   | Video duration | Audio  |
| --------------------------------- | ---------- | ---------- | -------- | -------------- | ------ |
| Madrid-Munich-Bangkok-Munich.mp4  | 1080×1920  | 30         | 1,438    | 47.933333 s    | Silent |
| Evenes-Madrid-Munich.mp4          | 1920×1080  | 30         | 1,017    | 33.9 s         | AAC    |
| Evenes-Madrid-Munich-vertical.mp4 | 1080×1920  | 30         | 1,017    | 33.9 s         | AAC    |
| portrait.mp4                      | 360×640    | 30         | 452      | 15.066667 s    | Silent |
| `plane-*.mp4` and `car-*.mp4`     | 640×360    | 24         | 387 each | 16.125 s each  | Silent |

All twelve theme and transport combinations passed the frame count and decode checks. Visual review also exposed breaks in the ground route where the terrain hid parts of the line. After a depth adjustment to the vehicle, shadow and route, the same Alpine crossing was checked in all six themes. The repeat Cinematic Atlas car export decoded all 387 frames. The change only affects ground routes.

## 19 December 2026 · Initial exports

| File in samples/                  | Dimensions | Frame rate | Frames  | Video duration  | Audio  |
| --------------------------------- | ---------- | ---------- | ------- | --------------- | ------ |
| Atlantic.mp4                      | 1920×1080  | 30         | 225     | 7.5 s           | AAC    |
| Atlantic-vertical.mp4             | 1080×1920  | 30         | 225     | 7.5 s           | AAC    |
| Atlantic-4k60.mp4                 | 3840×2160  | 60         | 150     | 2.5 s           | AAC    |
| Evenes-Madrid-Munich.mp4          | 1920×1080  | 30         | 389     | 12.966667 s     | AAC    |
| Evenes-Madrid-Munich-vertical.mp4 | 1080×1920  | 30         | 389     | 12.966667 s     | AAC    |
| `plane-*.mp4` and `car-*.mp4`     | 640×360    | 24         | 34 each | 1.416667 s each | Silent |
| portrait.mp4                      | 360×640    | 30         | 39      | 1.3 s           | Silent |

The twelve Alpine clips cover Cinematic Atlas, Realistic Satellite, Miniature 3D, Dark Cinematic, Minimal Light and Political Map, each with a plane and car. They intentionally use a short direct line from Innsbruck to Cortina to compare rendering. The car example uses the direct terrain fallback. The GPX and simulated router tests exercise track geometry separately. The three showcase exports run with network access disabled after caching. FFprobe verifies stream properties and reads every frame of the theme matrix and showcase files. FFmpeg decodes each of those files and fails on decode errors. The test scripts use FFmpeg for verification and extracting stills only.

Local generated reports are in `samples/results.json` and the three `samples/Atlantic*.json` files. Terrain screenshots are in `samples/Alps.png`, `samples/Dolomites.png` and `samples/Fjords.png`. The final output carries a map attribution comment, which can be removed by third-party video platforms.

## Boundaries of the checks

These results cover a desktop browser and a simulated phone viewport using local production builds. They do not establish device-independent pixels, byte-identical H.264, compatibility with Safari or physical phones, continuous 60 fps preview, unlimited memory, correct routing on every provider, complete geographic coverage or visual parity with a commercial map editor.
