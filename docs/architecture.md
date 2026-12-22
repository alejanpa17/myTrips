# Travel Wrapped architecture

A trip is an ordered list of stops and options. The editor turns that data into a film that can be drawn at any frame. Preview, single-frame seeking and MP4 export all use the same timeline and studio.

## Source map

Cross-folder imports use `@/` for [src](/src). Imports within a folder stay relative. Unit tests live beside the modules they exercise.

| Folder                | Responsibility                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------- |
| [app](/src/app)       | React entry point, playback clock, project and export controls, startup and service worker registration |
| [ui](/src/ui)         | Route editor, destination search, settings, dialogs and styling                                         |
| [state](/src/state)   | Projects, defaults, persistence, route files and road requests                                          |
| [search](/src/search) | Local place index, airport and city lookup, country detection and search worker                         |
| [data](/src/data)     | Theme presets, flag order and bundled terrain tile IDs                                                  |
| [story](/src/story)   | Film timing, route sampling, travel curves, stop labels, distances and the closing overview             |
| [render](/src/render) | Three.js studio, globe, terrain, camera, vehicles, country highlights, atlas worker and overlays        |
| [export](/src/export) | Soundtrack generation, codec checks and MP4 output                                                      |
| [perf](/src/perf)     | Optional draw timings, GPU queries and export counters enabled by `?perf=1`                             |

## State and storage

[The Zustand store](/src/state/store.ts) owns the active trip, project list, undo and redo stacks, settings and save status. Editing a project puts it first in the list. Autosave writes the list to the `trips` key in IndexedDB. Startup restores the first entry and passes its options through [restoreOptions](/src/state/config.ts). Undo and redo history stays in memory. Browser settings use the `settings` key in local storage.

[Playback](/src/app/usePlayback.ts) keeps the playhead, play state, rate and map exploration in a transient part of the store. Only the [preview](/src/ui/Preview.tsx) subscribes to the ticking clock. The player reads the same frame position. Seeking and playback leave undo history and autosave alone. Changes to project options use the normal edit history.

[App](/src/app/main.tsx) coordinates the active panel, [studio setup](/src/app/useStudio.ts) and [export progress](/src/app/useExportFlow.ts). The studio owns WebGL resources and caches. A project file contains the route and options, so opening it rebuilds the scene. The [route file module](/src/state/routeFile.ts) handles the portable formats.

## How a frame reaches the MP4

1. **Data.** Search or import supplies stops. [Road resolution](/src/state/useRoads.ts) uses imported tracks, cached routes or permitted routing requests. The [studio](/src/render/studio.ts) prepares vehicle models, imagery and terrain for the route. If a custom image fails, the bundled Earth texture remains available.
2. **Timeline.** [timeline](/src/story/timeline.ts) calculates distances, takeoffs and landings, then assigns frame ranges to the intro, travel, transitions and optional overview. The player and chapter bar use those ranges. [Travel curves](/src/story/travel.ts) and [camera framing](/src/render/camera.ts) determine how a given time maps to a pose.
3. **Story.** During each draw the studio samples the film and projects locations into the camera view. [story](/src/story/story.ts) uses that time and projection to place arrival effects, stop labels, distance text and the overview. It returns occupied space so the studio can avoid label collisions.
4. **Studio.** [createStudio](/src/render/studio.ts) updates the terrain, route, camera and vehicles. It renders terrain into a target, then composites the scene and overlays into the output canvas. Preview and export take turns using this prepared scene on the main thread.
5. **Overlay.** The [overlay renderer](/src/render/overlay.ts) caches reusable artwork such as flags and text. Placement, scale and opacity still follow the sampled frame. The studio uploads new textures before the final scene pass.
6. **Export.** Opening the dialog starts the [H.264 capability check](/src/export/export.ts). Download waits for fonts and the selected configuration. The studio uses a second WebGL renderer on an OffscreenCanvas when available and falls back to the hidden preview canvas. Mediabunny takes the rendered canvas through `CanvasSource`, optionally adds [synthesized audio](/src/export/audio.ts) as AAC and finalizes an in-memory MP4. Cancellation stops the loop and releases unfinished output.

## Story phases

The [timeline](/src/story/timeline.ts) owns the phase boundaries. Its `frame(time)` function clamps the requested time and dispatches to one of four samplers. A route without legs stays idle.

| Sampler           | State at the requested time                                                       |
| ----------------- | --------------------------------------------------------------------------------- |
| `introPhase`      | Opening view before the first takeoff                                             |
| `legPhase`        | Travel along the active leg, including vehicle opacity, scale and departure pulse |
| `transitionPhase` | Gap before the next departure, with the previous leg as the arrival               |
| `overviewPhase`   | Final arrival and recap, with a separate clock scaled to the chosen outro length  |

Each sampler uses the same calculation for position, arrival effects and highlights. A landing can remain visible during the next leg. The [story layer](/src/story/story.ts) uses this sampled state to reserve space, place the distance counter, draw markers before their labels and paint the overview. It reuses the card layout while the title and dimensions stay the same.

## Studio resources

[The studio](/src/render/studio.ts) keeps one prepared scene for preview and export. Each draw updates the view, vehicles, routes and labels in order before submitting both passes. The modules share these resources for the lifetime of a studio.

| Module                                       | Responsibility                                                                                                                                         |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Globe](/src/render/globe.ts)                | Load the map, terrain, atlas and flags. Prepare route-specific imagery and elevation data, sample surface heights and pick map coordinates.            |
| [Pipeline](/src/render/pipeline.ts)          | Own the camera and renderers, resize the terrain target and overlay, apply post-processing and release WebGL contexts on abort.                        |
| [Scene view](/src/render/sceneView.ts)       | Apply the sampled camera pose, sun and highlights. Return the vehicle location, scale and view basis for this draw.                                    |
| [Route sampler](/src/render/routeSampler.ts) | Apply elevation and flight height along a leg. Immediate height queries share a scratch vector. Callers retaining a point supply a destination vector. |
| [Vehicle layer](/src/render/vehicleLayer.ts) | Load models and update incoming and outgoing vehicles, depth masks, shadows and animation.                                                             |
| [Route lines](/src/render/routeLines.ts)     | Draw the current route, completed legs and contrails. Keep road bends at each detail level and reuse line buffers across seeks.                        |
| [Labels](/src/render/labels.ts)              | Project night lights, draw the story and place country and city labels around it.                                                                      |

The pose and sample buffers belong to the current draw. The next draw can overwrite them. Export awaits canvas submission before requesting another frame. Aborting the studio releases the renderers and closes the flag and atlas bitmaps.

## Workers and offline assets

- [The search worker](/src/search/places.worker.ts) builds the place index and looks up destinations. [The directory](/src/search/directory.ts) matches responses to request IDs. Cancelling a lookup removes its callback, so a late reply cannot replace newer suggestions.
- [The atlas worker](/src/render/atlas.worker.ts) turns `world.pmtiles` into map layers and transfers the bitmap back. [The loader](/src/render/atlas.ts) falls back to the main thread when workers or OffscreenCanvas are unavailable or the worker fails.
- [The PWA build script](/scripts/pwa.mjs) generates `dist/sw.js` from the production asset list. The service worker caches the core search files first, followed by the other assets. Village files enter the cache on demand. A new build changes the cache key.

## Why frame timing is repeatable

For a fixed route, options, source data and frame rate, the timeline sets an integer frame count. The duration is `frameCount / fps`. Seeking to the displayed end holds the last drawable frame. Export visits each index `n` from zero through `frameCount - 1` and calls `draw(n / fps)`. The encoder receives that timestamp and a duration of `1 / fps`. Waiting for capacity delays the next call without advancing film time or dropping a frame.

Repeatability has limits. Fonts, rasterization, downloaded terrain and hardware encoders can vary between devices. The [story test](/tests/story.spec.ts) and [road test](/tests/road-sample.spec.ts) compare preview pixels with the input to the encoder before lossy compression. They also check the exported stream. See [validation](/docs/validation.md) for measured results and [performance](/docs/performance.md) for profiling instructions.
