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

1. The demo and new projects start with the name **Travel Wrapped**. Press Space to play or pause. Drag along the timeline to scrub, click a chapter to jump to its first frame, or use the left and right arrow keys on the scrubber to move by one frame. The speed button beside the speaker changes preview playback only.
2. Open the project name to create, rename or switch projects. Changes save automatically in this browser. Use the undo and redo buttons or Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z. On small screens the project menu also contains the history controls.
3. Choose **Add destination** for a town, country, airport name, IATA or ICAO code or decimal latitude and longitude. **Paste route** accepts lines, semicolons and arrows. Try `MAD > EVE > MAD > MUC > INN > MUC > PRG > MUC`. Review the selected matches before adding them. **Pick on map** lets you drag, zoom and tap on Earth. A stop's menu has its coordinates, date, duplicate, move, insert and delete controls.
4. Click the file icon next to **Destinations** to append a GPX track, GPX waypoints, KML LineString, GeoJSON points or LineStrings, or a text list. Start an empty project to use a track by itself. Each track becomes a leg with two named endpoints and intermediate coordinates. Give the endpoints short names for the film.
5. Choose the transport between two stops. Aircraft use great circles. Imported GPS tracks take priority. For a car, convertible, camper van, motorcycle, bus, bicycle or walking leg, choose **Use real roads** once to enable automatic routing. Routes are prepared before playback and saved in IndexedDB. A **Direct** warning identifies a leg that will follow the terrain between the two points. Trains and boats need imported tracks for an accurate path.
6. **Style** controls the six themes, relief, layers, colors, lights and focus effects. Move an effect to zero to disable it. In Political Map select a country and adjust its fill. **Motion** sets camera zoom, pitch, intro and outro rotation, travel speed, vehicle size, paint, altitude, contrails and the original instrumental score. The Motion speed slider changes the exported duration.
7. Choose 16:9, 9:16, 1:1 or 4:5 above the preview. **Export video** offers short sides of 360, 720, 1080 or 2160 pixels and 24, 30 or 60 fps. Keep the tab open. The preview hides during export while the dialog shows progress and estimated time remaining. Finishing or cancelling restores the preview at your playhead. The finished file downloads without a watermark. Basic source credits are stored in the MP4 comment field. Platforms may discard metadata, so include applicable [map and imagery credits](/CREDITS.md) in the post or accompanying description.

### Anti-aliasing

Choose **High quality** (default) or **Fast** in **Settings** or **Export video**. High quality requests edge smoothing for vehicles and route lines. Fast turns it off to reduce GPU work, which can help at 4K. Fine edges may look jagged. Both modes keep your chosen resolution and frame rate.

The choice applies to previews and exports for all projects in this browser. Save it in Settings or change it immediately in the export dialog. The globe reloads briefly and keeps your timeline position.

## Find a destination

Try `Hallstatt, Austria`, `Santa Cruz España`, `Paris TX`, `München` or `47.56, 13.65`. Use ↑ and ↓ to choose a match, Enter to add it and Escape to close. A country adds its capital with the country code. For example, paste `MAD > Hallstatt > Liechtenstein > MUC` to visit Madrid, Hallstatt, Vaduz and Munich. Review the region, country and airport codes in each dropdown. Edit unmatched entries before adding the route.

The first production visit caches 7.18 MB of search data covering 243,856 populated places, 250 countries and territories and 9,702 airport and exact-code records. Additional village files load by name prefix and work offline after their first lookup. The geographic data comes from GeoNames (CC BY 4.0), OurAirports and Natural Earth (public domain). See [credits](/CREDITS.md) and [measurements](/docs/research.md#destination-search).

## Save or share a route

Select **Export route** next to **Import travel file** in Destinations. Downloads work offline. The filename comes from the project name, for example `Travel-Wrapped.json`.

- **JSON** saves the full project. Version 1 includes the ordered stops, country and airport codes, coordinates, dates, transport and vehicle settings for each incoming leg, route geometry, map theme, animation options and frame rate.
- **Plain text** puts a pasteable route such as `MAD > MUC > BKK` on the first line. Keep **Include project settings** enabled for lossless re-import. Turning it off saves only the list and opens the usual bulk review on import.
- **GPX**, **KML** and **GeoJSON** include geographic coordinates plus the project metadata. Some other editors discard metadata. Keep the original file to preserve the settings.

Importing a project opens a separate copy. Other travel files still append stops or tracks. Unknown project versions produce an error. Downloaded files exclude internal project IDs, browser preferences, service credentials and cached tiles. They include exact locations, dates and any routed or imported track geometry. A direct fallback remains direct when imported. Review the route before sharing it.

## Trip story

Try `MAD > MUC > BKK > MUC`. The camera tracks the vehicle with a small lead. A nearby destination appears immediately. Distant destinations fade in on approach. A trail grows behind the vehicle. Completed legs stay visible at reduced brightness, including when you fly back along the same route. At touchdown the vehicle shrinks over 0.1 seconds and the dot expands. The distance appears below the dot for up to 1.2 seconds and moves out of view with it. The next vehicle starts moving after 0.1 seconds and fades in as it accelerates.

**Motion** sets travel speed from 0.4 to 16. The default of 10 gives Madrid → Munich about 0.69 seconds of travel and Munich → Bangkok about 0.91 seconds. Movement lasts between 0.1 and 5 seconds per leg by default. The intro lasts 0.35 seconds. Country highlights fade in over 0.2 seconds, hold for up to 2.5 seconds and fade out over 0.4 seconds.

**Style** sets the tint, padding and corner radius of the flag labels. Minimal Light uses dark lettering on a pale background. Labels stay above their dots and move up to clear the vehicle.

New projects start with white vehicles at size 0.7, contrails off, a 0.1 second moving fade and camera zoom 0.2. Label backgrounds start at 55% opacity. **Motion → Reset to defaults** applies these settings to an existing project. Saved projects retain their names and in-range choices. The zoom range is 0.1 to 2.2.

The player includes Intro when enabled, travel, transitions and Overview. Chapter widths count the video frames in each phase. Changing the export frame rate updates the time display and frame boundaries. The clock includes milliseconds and stops at the end of the last encoded frame. The vehicle fade overlaps travel and changes no chapter lengths.

The header controls the editor appearance. **System** follows the device, and **Dark** or **Light** override it locally. All three keep the film’s selected map theme.

Existing projects keep their saved theme settings. Select **Style → Cinematic Atlas** again to apply the updated preset with 2.85× relief, or choose **Miniature 3D** for 3× relief and tilt-shift.

**Settings → Use miles for this project** changes the route list, footer, landing distances and final total together. Each leg is rounded separately before summing. The closing sequence defaults to 3 seconds and shows the full globe, visited flags, total distance, leg count and unique stops including the origin. Repeated coordinates count once.

In **Motion**, set **Outro length (s)** to 0 to end the film on the last leg. **Overview Title** defaults to “Travel Wrapped” and appears above the distance in the closing card. Edit it for each project or clear it to hide the heading. The project name and export filename stay the same.

Run `npx playwright test tests/story.spec.ts` after building for a portrait export and frame comparisons. See [the visual audit](/docs/research.md#visual-audit) for the comparison with the reference stills.

## Privacy and offline use

The first production visit installs a service worker and caches the application, fonts, models, directory, map and relief. Allow this download to finish before going offline. The browser's install command adds the PWA where supported. The Vite development server does not install a worker. Browser storage eviction or clearing site data removes local assets and projects. Projects use IndexedDB. Preferences and optional keys use localStorage and are readable by scripts on the origin. Use a dedicated origin if you need isolation. There is no telemetry, online project store or upload of travel files.

All online enhancements are opt-in. Use HTTPS endpoints that allow cross-origin requests, caching and publication. A URL may contain `{key}` to insert your encoded key. You are responsible for rights and attribution for custom services. The settings credit appears in the credits dialog.

| Setting                                     | Contract and information shared                                                                                                                                                                                                                                                                                 | Fallback                                                                                                                |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Stream detailed terrain                     | Terrarium PNG template with `{z}`, `{x}`, `{y}`. The AWS Terrain Tiles endpoint receives tile addresses around eligible legs, which can reveal approximate areas of travel.                                                                                                                                     | Cached tiles, bundled regional relief in local mode, global ETOPO elevation                                             |
| Earth image                                 | One full-world equirectangular image, ideally 2:1, longitude −180° at its left edge. The browser requests this image.                                                                                                                                                                                           | Bundled Earth day texture                                                                                               |
| Driving, cycling and walking OSRM base URLs | After permission, a route request shares two coordinates and the profile. Empty fields use [FOSSGIS](https://routing.openstreetmap.de/about.html). Custom base URLs can include a path and query parameters such as `?token={key}`. The app adds `/route/v1/{profile}/{coordinates}` and requests full GeoJSON. | Previously cached geometry is available offline. Failed or disabled routing uses a direct path and warns in the editor. |
| Manual online search                        | Off by default. Enable in Settings, then click **Search online** to send the text to the displayed provider. The default [Photon demo](https://github.com/komoot/photon#demo-server) is for occasional use. For regular use configure your own Photon GeoJSON or compatible JSON array endpoint with `{q}`.     | Successful results are cached in IndexedDB by provider and query. Local results and map picking remain available.       |

## Implementation

See the [architecture guide](/docs/architecture.md) for the path from a stop to an encoded frame and the [performance guide](/docs/performance.md) for the measurement tools.

React, TypeScript, Vite, Tailwind, Zustand and Lucide make up the editor. A [polar framing experiment](/docs/research.md#first-projection-experiment) led to the choice of a spherical renderer. Three.js renders Earth, depth-aware post-processing, models and route lines with WebGL2. Other canvases prepare textures. An offscreen worker decodes a local PMTiles MVT archive. A main-thread path handles browsers without OffscreenCanvas. The timeline samples spherical arcs or cumulative GPS distances and applies a critically damped tracking filter sampled at the requested time. Terrain uses camera-centered rings with denser geometry near the subject, bilinear height samples and generated normals.

Preview and export take turns drawing the same prepared scene on the main thread. The first export creates a separate WebGL2 renderer on an OffscreenCanvas. It reuses that renderer on subsequent exports and shrinks its drawing buffer between runs. If offscreen WebGL2 is unavailable, the hidden preview canvas handles the export. Mediabunny CanvasSource captures the canvas at each frame index divided by the selected frame rate, manages WebCodecs H.264 encoding and waits for capacity before the next frame. The MP4 can include a Web Audio soundtrack encoded as AAC. Rendering speed changes the wait time. Browser codecs, rasterization, font coverage and different source data can change output across devices.

## Formatting and linting

Run `npm ci` at the repository root to install the app and lint tools from the same lockfile. Use `npm run format` to apply Prettier, `npm run format:check` to check formatting without writing files, and `npm run lint` for ESLint and React Hooks checks. CI runs both checks before the unit tests and treats lint warnings as failures.

The app uses TypeScript 7. The [lint workspace](/tools/lint/package.json) provides TypeScript 6 for [typescript-eslint's compiler API requirements](https://github.com/typescript-eslint/typescript-eslint/issues/12518). The root `ts-api-utils` override keeps that dependency on the same API as the parser. Update the two TypeScript 6 pins together.

## Test and generate samples

See [the validation record](/docs/validation.md) for measured export properties, test coverage and device limitations.

```sh
npx playwright install chromium
npm run check
npm run showcase
npm run showcase -- --portrait
npm run showcase -- --uhd
```

`npm run check` runs Vitest, type checking, production bundling and Playwright. The Playwright server uses the existing production build on port 4173. Use `npm run samples` after building to repeat just the six themes × two modes test. It exports twelve short 640×360 clips at 24 fps and saves decoded stills and an FFprobe report in `samples/`. Another test exports a portrait clip while offline. `npm run showcase` creates a 1920×1080 Atlantic crossing with music through the production interface. It checks H.264, audio, frame count, rate and duration with FFprobe and decodes the video with FFmpeg. The portrait switch produces 1080×1920. The UHD switch tests a faster 3840×2160 export at 60 fps. These binaries are test dependencies only. Generated samples are ignored by Git.

The road sample replays the recorded [Innsbruck–Prague track](/scripts/inn-prague.json.gz), reloads offline, verifies the IndexedDB route and compares the preview to the encoder input. To opt into one public routing request, set `ROAD_SAMPLE=1` for `npx playwright test tests/road-sample.spec.ts`. This mode reuses the service response in `.cache/inn.json` after the first run. Public service data may change.

### Browser checks in CI

Run `npm run build` first for either suite. Both use the production build.

| Trigger                                        | Command             | Coverage                                                                                                                                     |
| ---------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Every branch push and pull request into `main` | `npm run e2e:smoke` | Appearance, data, editor, export, route-file and search specs, including offline use, cancellation and small MP4 exports                     |
| Manual run or nightly at 03:23 UTC             | `npm run e2e`       | All smoke tests plus anti-aliasing, Evenes, motion, performance, the recorded road sample, routing, all theme samples and 1080p story parity |

The full workflow runs both Evenes exports with music on macOS using Google Chrome because [desktop Linux browsers lack WebCodecs AAC encoding](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection#aac). Three Ubuntu jobs divide the other tests using Playwright sharding. Ubuntu uses Chromium for browser checks and the installed Google Chrome for specs that require H.264. The smoke suite uses one Ubuntu job.

Failed jobs retain the HTML report and traces for seven days. Download the Playwright artifact from the run summary, extract it and run `npx playwright show-report playwright-report` from the extracted directory.

## Deployment

Deploy only `dist/`. All asset paths are relative so the application also works in a repository subdirectory. In the repository's **Settings → Pages**, choose **GitHub Actions** as the source. The [Pages workflow](/.github/workflows/pages.yml) publishes only on pushes to `main` after both the unit/build job and the Playwright job pass. Pull requests, other branch pushes, manual runs and nightly checks cannot deploy. Deploy through HTTPS with the generated `sw.js` in the site root alongside `index.html`.

## Refresh derived assets

For search data alone, run `node scripts/download-data.mjs --places-only`, then `python scripts/data.py --places-only`. The latter uses only the Python standard library. Keep the generated files together in the same release. After `npm run build`, run `node scripts/search-bench.mjs` to measure production worker latency and `npx playwright test tests/search.spec.ts` to check offline behavior.

Normal builds use the checked-in assets. To refresh the data from its publishers, install curl and Python with numpy, Pillow, rasterio and pmtiles. The upstream data changes over time. Allow additional disk space for the raw NOAA raster.

```sh
node scripts/download-data.mjs
python scripts/data.py
node scripts/vector.mjs
python scripts/pack.py
node scripts/regions.mjs
node scripts/models.mjs
node scripts/flags.mjs
node scripts/icon.mjs
```

The model generator constructs original glTF meshes from hull stations, profiles and individual components. The icons script requires Playwright Chromium. Flags are the 4×3 SVGs in flag-icons. See [CREDITS.md](/CREDITS.md) and [the MIT license](/LICENSE).

## Limits

- Playback, paused frames and MP4 exports use the same 8,320-vertex terrain mesh at every resolution. A higher resolution adds pixels while the terrain geometry stays the same. Fine ridges may look softer, especially on close mountain routes.
- Natural Earth at 1:50m and the bundled imagery have finite detail. The app has no global street or building layer. The regional inset redraws the same geographic source. The satellite theme uses an adapted Earth day composite. Very close views can look soft.
- Local elevation combines a coarse worldwide grid and 58 regional Terrarium tiles. Optional streaming selects a detail level for the project, uses a working set of up to 100 requested tiles and fills gaps from the global grid. It does not stream an unlimited multilevel terrain pyramid. Over steep terrain the exaggerated vehicle footprint and surface ribbon can still intersect ridges or show gaps.
- Contact shadows, atmospheric scattering, night lighting, ambient occlusion, bloom and motion blur are artistic approximations. The score is a synthesized loop. Models have different silhouettes and moving details, with shared paint presets. There is no guarantee of commercial-reference visual parity.
- Spelling suggestions cover the core directory. Small settlements outside it need a matching name prefix and a cached file when offline. For destinations without a capital the country result uses a map location. Natural Earth boundaries can misclassify coastal points. Multiple GPX track segments are concatenated. The app is for illustration, never navigation.
- The MP4 and soundtrack are assembled in memory. Long projects and high resolutions can exceed browser memory or codec capability. Editing 365 stops is covered by tests. A full year-length render, physical phones and cross-device byte identity have not been verified. A short 4K60 export was decoded successfully on the Windows test machine.
