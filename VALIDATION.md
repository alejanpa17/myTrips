# Validation record

Tested 19–20 December 2026 on Windows with Node 24, Chromium through Playwright 1.66.1, WebGL2 and the installed FFmpeg and FFprobe test binaries. Tests exercise the static production build. Hardware acceleration, installed fonts, browser codecs and provider responses can vary.

## Round 2 acceptance

The [portrait export](samples/Madrid-Munich-Bangkok-Munich.mp4) uses MAD → MUC → BKK → MUC at the default speed. The [contact sheet](samples/Madrid-Munich-Bangkok-Munich.jpg) shows 15 decoded frames in time order. Generated files stay local in `samples/`.

| Check | Evidence |
| --- | --- |
| Visual review | [Five scale comparisons](VISUAL_GAP.md) cover Brazil, Scandinavia, the Baltics, Mestia and the closing globe. Fine mountain detail is still softer than the reference. |
| Departure and arrival | The 3.4, 14.9 and 28.7 second samples show the two active stops before each takeoff. Repeated Munich visits use one pin. |
| Vehicle transitions | The timeline test checks three independent spawns and the fade after each landing. A separate mixed-mode test switches from plane to car to plane. |
| Leg distance | The cards count to 1,496 km, 8,800 km and 8,800 km. Settings also produced 930 mi, 5,468 mi and 5,468 mi, totaling 11,866 mi. |
| First visits | The timeline scan found ES, DE and TH once each. The 39 second frame shows the return to Munich with only the distance card. |
| Overview | At 47 seconds the globe shows the highlighted countries and routes. The card shows 3 countries, 3 legs, 3 unique stops including Madrid and 19,096 km. The outward and return routes coincide. |
| Preview and export | At equal resolution all 15 sampled preview canvases matched the export canvases pixel for pixel at the WebCodecs input. H.264 compression changes decoded pixels. |
| Media | FFprobe counted 1,438 H.264 frames at 1080 × 1920 and 30 fps. The file lasts 47.933333 seconds. FFmpeg decoded it fully without errors. |
| Automated checks | All 15 Vitest cases passed. The browser test in `tests/story.spec.ts` exports offline and verifies both units, the video stream and frame equality. |

The comparison times in seconds are 1, 3.4, 6, 10.7, 11.4, 14.9, 19, 24.5, 25.3, 28.7, 33, 38.2, 39, 42 and 47. The last two seconds keep the stats fixed while the globe turns slowly.

I also checked the production editor offline at 47 seconds in [landscape](samples/Madrid-summary-16x9.jpg), [square](samples/Madrid-summary-1x1.jpg), [4:5](samples/Madrid-summary-4x5.jpg) and [portrait](samples/Madrid-summary-9x16.jpg). All four views kept the card clear of the globe. Raising the country hold by 0.1 seconds extended this three-country film by 0.3 seconds. Undo restored the previous duration.

## Reproduce

Run `npm ci`, `npx playwright install chromium` and `npm run check`. The latter runs unit tests, TypeScript, Vite, service worker generation and Playwright. Run `npm run showcase`, `npm run showcase -- --portrait` and `npm run showcase -- --uhd` to recreate the Atlantic files. See [the README](README.md) for user controls, optional services and limits.

## Coverage

* Fifteen unit tests cover geodesics, the date line, poles, antipodes, repeated stops, arc-length interpolation, exact endpoint elevation, spline endpoints, retaining turns, terrain grid interpolation, aliases, track reversal, unit conversion, country detection from bundled polygons, the leg state machine and camera continuity.
* In addition to the story test, nine Playwright tests cover a 365-stop editable itinerary, deliberate service failures, project switching, bulk input, undo and redo, offline reload, map clicks, GPX, all 13 transport modes, repeatable canvas pixels after seeking, mobile viewport layout, mountain regions, a simulated OSRM service and video exports. The simulated router receives one selected pair only after clicking the dedicated action. No requests to real geocoders or public OSRM demo servers are necessary.
* Run `npx playwright test tests/evenes.spec.ts` after building to exercise Evenes → Madrid → Munich. The tests enter EVE, MAD and MUC offline, check both flights and their combined 4,836 km, advance the preview to Madrid, then export the entire trip and count the decoded frames.
* The local directory has 34,296 city and 12,000 airport records. The browser test for a 365-stop year uses repeated airport codes. It seeks to the final leg, reverses and reloads. Full-duration encoding of that itinerary was not attempted.
* A local deployment check served the build from `/myTrips/`, waited for service worker activation, disabled network access and reloaded. It found 371 cached assets, four demo stops and an enabled export control, with no requests outside the application path.
* The first vertical slice used a two-stop map, animated plane and browser H.264 export. FFprobe reported 640×360, 24 fps, 60 frames and 2.5 seconds before the editor and other vehicles were added.

## Round 2 browser exports

| File in samples/ | Dimensions | Frame rate | Frames | Video duration | Audio |
| --- | --- | --- | --- | --- | --- |
| Madrid-Munich-Bangkok-Munich.mp4 | 1080×1920 | 30 | 1,438 | 47.933333 s | Silent |
| Evenes-Madrid-Munich.mp4 | 1920×1080 | 30 | 1,017 | 33.9 s | AAC |
| Evenes-Madrid-Munich-vertical.mp4 | 1080×1920 | 30 | 1,017 | 33.9 s | AAC |
| portrait.mp4 | 360×640 | 30 | 452 | 15.066667 s | Silent |
| plane-*.mp4 and car-*.mp4 | 640×360 | 24 | 387 each | 16.125 s each | Silent |

All twelve theme and transport combinations passed the frame count and decode checks. Visual review also exposed breaks in the ground route where the terrain hid parts of the line. I adjusted the depth of the ground vehicle, shadow and route, then inspected the same Alpine crossing in all six themes. I repeated the Cinematic Atlas car export and verified all 387 frames decoded. The change only affects ground routes.

## Historical exports before the story sequences

| File in samples/ | Dimensions | Frame rate | Frames | Video duration | Audio |
| --- | --- | --- | --- | --- | --- |
| Atlantic.mp4 | 1920×1080 | 30 | 225 | 7.5 s | AAC |
| Atlantic-vertical.mp4 | 1080×1920 | 30 | 225 | 7.5 s | AAC |
| Atlantic-4k60.mp4 | 3840×2160 | 60 | 150 | 2.5 s | AAC |
| Evenes-Madrid-Munich.mp4 | 1920×1080 | 30 | 389 | 12.966667 s | AAC |
| Evenes-Madrid-Munich-vertical.mp4 | 1080×1920 | 30 | 389 | 12.966667 s | AAC |
| plane-*.mp4 and car-*.mp4 | 640×360 | 24 | 34 each | 1.416667 s each | Silent |
| portrait.mp4 | 360×640 | 30 | 39 | 1.3 s | Silent |

The twelve Alpine clips cover Cinematic Atlas, Realistic Satellite, Miniature 3D, Dark Cinematic, Minimal Light and Political Map, each with a plane and car. They intentionally use a short direct line from Innsbruck to Cortina to compare rendering. The car example uses the direct terrain fallback. The GPX and simulated router tests exercise track geometry separately. The three showcase exports run with network access disabled after caching. FFprobe verifies stream properties and reads every frame of the theme matrix and showcase files. FFmpeg decodes each of those files and fails on decode errors. The test scripts use FFmpeg for verification and extracting stills only.

Local generated reports are in `samples/results.json` and the three `samples/Atlantic*.json` files. Terrain screenshots are in `samples/Alps.png`, `samples/Dolomites.png` and `samples/Fjords.png`. The final output carries a map attribution comment, which can be removed by third-party video platforms.

## Boundaries of the checks

These results cover a desktop browser and a simulated phone viewport using local production builds. They do not establish device-independent pixels, byte-identical H.264, compatibility with Safari or physical phones, continuous 60 fps preview, unlimited memory, correct routing on every provider, complete geographic coverage or visual parity with a commercial map editor.
