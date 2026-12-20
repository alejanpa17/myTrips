# Travel Wrapped

Build a travel film from cities, airport codes, coordinates or a GPS track. Preview it on a 3D globe and download an H.264 MP4. The renderer, map data, project store and encoder run in the browser. The static site needs no account, key or application server.

## Run locally

Use Node.js 24 and npm. The lockfile and initial assets are included.

```sh
npm ci
npm run dev
```

Open the localhost URL printed by Vite. For an installable build use the following commands.

```sh
npm run build
npm run preview
```

Use localhost or HTTPS. WebGL2 is required. Export also needs a browser and device with a WebCodecs H.264 encoder. Music requires AAC encoding support. For the tested path use Chromium on Windows. The app checks codec support before encoding. Reduce the size or frame rate if the device rejects a configuration.

## Make a film

1. The demo opens over the Atlantic. Press Space to play or pause and drag anywhere on the timeline to scrub. The speed button beside the speaker changes preview playback only.
2. Open the project name to create, rename or switch projects. Changes save automatically in this browser. Use the undo and redo buttons or Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z. On small screens the project menu also contains the history controls.
3. Choose **Add destination** for a city, airport name, IATA or ICAO code or decimal latitude and longitude. **Paste route** accepts lines, semicolons and arrows. Try `MAD > EVE > MAD > MUC > INN > MUC > PRG > MUC`. Review the selected matches before adding them. **Pick on map** lets you drag, zoom and tap on Earth. A stop's menu has its coordinates, date, duplicate, move, insert and delete controls.
4. Click the file icon next to **Destinations** to append a GPX track, GPX waypoints, KML LineString, GeoJSON points or LineStrings, or a text list. Start an empty project to use a track by itself. Each track becomes a leg with two named endpoints and intermediate coordinates. Give the endpoints short names for the film.
5. The transport button between stops changes the incoming leg. Aircraft use great circles. Ground and water modes use track coordinates when present. Without a track or an explicitly requested road route, a direct surface path can cross mountains, water or land. The editor flags this. For scenic roads, rail, ferry and walking paths, use an appropriate track.
6. **Style** controls the six themes, relief, layers, colors, lights and focus effects. Move an effect to zero to disable it. In Political Map select a country and adjust its fill. **Motion** sets camera zoom, pitch, intro and outro rotation, travel speed, vehicle size, paint, altitude, contrails and the original instrumental score. The Motion speed slider changes the exported duration.
7. Choose 16:9, 9:16, 1:1 or 4:5 above the preview. **Export video** offers short sides of 360, 720, 1080 or 2160 pixels and 24, 30 or 60 fps. Keep the tab open. The finished file downloads without a watermark. Basic source credits are stored in the MP4 comment field. Platforms may discard metadata, so include applicable [map and imagery credits](CREDITS.md) in the post or accompanying description.

## Trip story

Try `MAD > MUC > BKK > MUC`. The current pair of pins appears before takeoff. Earlier stops become dots. The vehicle fades out on arrival and a new one spawns for the next leg. Each first country visit, including the origin, gets a flag and a terrain-following highlight. Change its timings under **Motion → Country highlight**. A registered airport code resolves border ambiguity. Coordinates use Natural Earth polygons.

Existing projects keep their saved theme settings. Select **Style → Cinematic Atlas** again to apply the updated preset with 2.85× relief, or choose **Miniature 3D** for 3× relief and tilt-shift.

**Settings → Use miles for this project** changes the route list, footer, arrival cards and final total together. Each leg is rounded separately before summing. The last 7.5 seconds show the full globe, visited flags, total distance, leg count and unique stops including the origin. Repeated coordinates count once.

Run `npx playwright test tests/story.spec.ts` after building for a portrait export and frame comparisons. See [the visual audit](VISUAL_GAP.md) for the comparison with the reference stills.

## Privacy and offline use

The first production visit installs a service worker and caches the application, fonts, models, directory, map and relief. Allow this download to finish before going offline. The browser's install command adds the PWA where supported. The Vite development server does not install a worker. Browser storage eviction or clearing site data removes local assets and projects. Projects use IndexedDB. Preferences and optional keys use localStorage and are readable by scripts on the origin. Use a dedicated origin if you need isolation. There is no telemetry, online project store or upload of travel files.

All online enhancements are opt-in. Use HTTPS endpoints that allow cross-origin requests, caching and publication. A URL may contain `{key}` to insert your encoded key. You are responsible for rights and attribution for custom services. The settings credit appears in the credits dialog.

| Setting | Contract and information shared | Fallback |
| --- | --- | --- |
| Stream detailed terrain | Terrarium PNG template with `{z}`, `{x}`, `{y}`. The AWS Terrain Tiles endpoint receives tile addresses around eligible legs, which can reveal approximate areas of travel. | Cached tiles, bundled regional relief in local mode, global ETOPO elevation |
| Earth image | One full-world equirectangular image, ideally 2:1, longitude −180° at its left edge. The browser requests this image. | Bundled Earth day texture |
| OSRM base URL | Open a road leg and choose the explicit router action. It sends only that pair of endpoints using the OSRM route API. Select a service supporting the requested driving, cycling or walking profile. The returned line is stored locally. | Direct terrain path |
| Geocoder | Nominatim-compatible JSON array with display_name, lat and lon. Include `{q}` in the URL. Only the explicit online search button sends the query. | Bundled GeoNames and OurAirports results |

## Implementation

React, TypeScript, Vite, Tailwind, Zustand and Lucide make up the editor. A [reproduced polar framing failure](RESEARCH.md) triggered the prompt's early renderer fallback. One Three.js WebGL2 context renders Earth, depth-aware post-processing, models and route lines to the visible canvas. Other canvases prepare textures. An offscreen worker decodes a local PMTiles MVT archive. A main-thread path handles browsers without OffscreenCanvas. The timeline samples spherical arcs or cumulative GPS distances and smoothly frames the vehicle and its destination. Terrain uses camera-centered rings with denser geometry near the subject, bilinear height samples and generated normals.

Preview and export call the same scene function. Data and models are prepared before stepping through the frames. WebCodecs receives a VideoFrame for every integer frame index. Mediabunny muxes MP4 with optional Web Audio PCM encoded as AAC. Rendering speed changes the wait time. Browser codecs, rasterization, font coverage and different source data can change output across devices.

## Test and generate samples

See [the validation record](VALIDATION.md) for measured export properties, test coverage and device limitations.

```sh
npx playwright install chromium
npm run check
npm run showcase
npm run showcase -- --portrait
npm run showcase -- --uhd
```

`npm run check` runs Vitest, type checking, production bundling and Playwright. The Playwright server uses the existing production build on port 4173. Use `npm run samples` after building to repeat just the six themes × two modes test. It exports twelve short 640×360 clips at 24 fps and saves decoded stills and an FFprobe report in `samples/`. Another test exports a portrait clip while offline. `npm run showcase` creates a 1920×1080 Atlantic crossing with music through the production interface. It checks H.264, audio, frame count, rate and duration with FFprobe and decodes the video with FFmpeg. The portrait switch produces 1080×1920. The UHD switch tests a faster 3840×2160 export at 60 fps. These binaries are test dependencies only. Generated samples are ignored by Git.

## Deployment

Deploy only `dist/`. All asset paths are relative so the application also works in a repository subdirectory. In the repository's **Settings → Pages**, choose **GitHub Actions** as the source. The [Pages workflow](.github/workflows/pages.yml) installs locked packages, runs the unit tests, builds the site and publishes that directory on pushes to main or manual dispatch. The browser test suite and showcase can be run locally before pushing. Deploy through HTTPS with the generated `sw.js` in the site root alongside `index.html`.

## Refresh derived assets

Normal builds use the checked-in assets. To refresh the data from its publishers, install curl and Python with numpy, Pillow, rasterio and pmtiles. The upstream data changes over time. Allow additional disk space for the raw NOAA raster.

```sh
node scripts/download-data.mjs
python scripts/data.py
node scripts/vector.mjs
python scripts/pack.py
node scripts/regions.mjs
node scripts/models.mjs
node scripts/icon.mjs
```

The model generator constructs original glTF meshes from hull stations, profiles and individual components. The icons script requires Playwright Chromium. Flags are the 4×3 SVGs in flag-icons. See [CREDITS.md](CREDITS.md) and [the MIT license](LICENSE).

## Limits

* Natural Earth at 1:50m and the bundled imagery have finite detail. The app has no global street or building layer. The regional inset redraws the same geographic source. The satellite theme uses an adapted Earth day composite. Very close views can look soft.
* Local elevation combines a coarse worldwide grid and 58 regional Terrarium tiles. Optional streaming selects a detail level for the project, uses a working set of up to 100 requested tiles and fills gaps from the global grid. It does not stream an unlimited multilevel terrain pyramid. Over steep terrain the exaggerated vehicle footprint and surface ribbon can still intersect ridges or show gaps.
* Contact shadows, atmospheric scattering, night lighting, ambient occlusion, bloom and motion blur are artistic approximations. The score is a synthesized loop. Models have different silhouettes and moving details, with shared paint presets. There is no guarantee of commercial-reference visual parity.
* The directory includes cities from cities15000 and airports with ICAO or IATA codes. Some small places and translated names are absent. Natural Earth boundaries can misclassify coastal points. Multiple GPX track segments are concatenated. The app is for illustration, never navigation.
* The MP4 and soundtrack are assembled in memory. Long projects and high resolutions can exceed browser memory or codec capability. Editing 365 stops is covered by tests. A full year-length render, physical phones and cross-device byte identity have not been verified. A short 4K60 export was decoded successfully on the Windows test machine.
