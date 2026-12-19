# Validation record

Tested 19 December 2026 on Windows with Node 24, Chromium through Playwright 1.66.1, WebGL2 and the installed FFmpeg and FFprobe test binaries. Tests exercise the static production build. Hardware acceleration, installed fonts, browser codecs and provider responses can vary.

## Reproduce

Run `npm ci`, `npx playwright install chromium` and `npm run check`. The latter runs unit tests, TypeScript, Vite, service worker generation and Playwright. Run `npm run showcase`, `npm run showcase -- --portrait` and `npm run showcase -- --uhd` to recreate the Atlantic files. See [the README](README.md) for user controls, optional services and limits.

## Coverage

* Nine unit tests cover geodesics, the date line, poles, antipodes, repeated stops, arc-length interpolation, exact endpoint elevation, spline endpoints, retaining turns, terrain grid interpolation, aliases and track reversal.
* Nine Playwright tests cover a 365-stop editable itinerary, deliberate service failures, project switching, bulk input, undo and redo, offline reload, map clicks, GPX, all 13 transport modes, repeatable canvas pixels after seeking, mobile viewport layout, mountain regions, a simulated OSRM service and video exports. The simulated router receives one selected pair only after clicking the dedicated action. No requests to real geocoders or public OSRM demo servers are necessary.
* Run `npx playwright test tests/evenes.spec.ts` after building to exercise Evenes → Madrid → Munich. The tests enter EVE, MAD and MUC offline, check both flights and their combined 4,836 km, advance the preview to Madrid, then export the entire trip and count the decoded frames.
* The local directory has 34,296 city and 12,000 airport records. The browser test for a 365-stop year uses repeated airport codes. It seeks to the final leg, reverses and reloads. Full-duration encoding of that itinerary was not attempted.
* An additional deployment check served the build from `/myTrips/`, waited for service worker activation, disabled network access and reloaded. It found 362 cached assets, four demo stops and an enabled export control, with no requests outside the application path.
* The first vertical slice used a two-stop map, animated plane and browser H.264 export. FFprobe reported 640×360, 24 fps, 60 frames and 2.5 seconds before the editor and other vehicles were added.

## Browser MP4 results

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

These results cover a desktop browser and a simulated phone viewport. They do not establish device-independent pixels, byte-identical H.264, compatibility with Safari or physical phones, continuous 60 fps preview, unlimited memory, correct routing on every provider, complete geographic coverage or visual parity with a commercial map editor. No public deployment was performed.
