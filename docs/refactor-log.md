# Travel Wrapped refactor log

Work started from `main` at `57dc43e` on `refactor/repo-cleanup`. Each step stops for review before the next begins. The current commit is identified by its subject until its hash can be recorded in the next step.

## Step 1 · Browser tests in CI

- [x] [`7d152ba`](https://github.com/alejanpa17/myTrips/commit/7d152baebb6d9a9c916227175c2a5e6fa33221da) · `ci: gate Pages deployment on Playwright browser tests`
- [x] [`d5abc69`](https://github.com/alejanpa17/myTrips/commit/d5abc69741336819772cd2f86eaaa8734af23e43) · `ci: run AAC exports on macOS and split the full browser suite`
- [x] Run the smoke suite on branch pushes and pull requests into `main`. Run the full suite on manual dispatch and nightly. See the [suite definitions](/README.md#browser-checks-in-ci).
- [x] Keep reports and failure traces for seven days. Restrict Pages publishing to pushes on `main` that pass both jobs.
- [x] Include the road export in the full suite using the recorded 7,468-point route. The optional live request remains available locally.

TypeScript, 50 unit tests, the production build and all 27 browser tests passed locally. The [first push](https://github.com/alejanpa17/myTrips/actions/runs/51155187477) passed 14 smoke tests and skipped deployment. The [first full run](https://github.com/alejanpa17/myTrips/actions/runs/51155294124) passed 25 tests on Linux. Both Evenes tests waited nine minutes for a download. They require AAC encoding, which desktop Linux browsers lack. The follow-up runs those exports on macOS with the same audio, video and timing assertions, reports dialog errors immediately, and splits the other 25 tests across three Ubuntu runners.

The [smoke run](https://github.com/alejanpa17/myTrips/actions/runs/51163212062) and [full run](https://github.com/alejanpa17/myTrips/actions/runs/51163235107) passed after the fix. All 27 tests ran, none were quarantined and both workflows skipped deployment.

## Step 2 · Formatting and linting

- [x] [`ea30605`](https://github.com/alejanpa17/myTrips/commit/ea306059eb143b164d1782471a832802cd157b3c) · `style: format with prettier` changed nine files in a formatting-only commit.
- [x] [`3be0a1b`](https://github.com/alejanpa17/myTrips/commit/3be0a1bd7932b5af7435a7787715c7944b517ccf) · `chore: enforce formatting, lint and stricter TypeScript checks` adds the tools, fixes the reported issues and runs the checks before unit tests in CI.
- [x] Enable `noImplicitOverride` and `noFallthroughCasesInSwitch`.
- [x] Measure `noUncheckedIndexedAccess` with `npx tsc --noEmit --noUncheckedIndexedAccess --pretty false`. Deferred after 449 diagnostics in 38 files, including 326 in application code and 123 in tests. Resolving these safely requires checking indexing assumptions throughout the renderer, data processing and tests.

A clean `npm ci` keeps the app compiler at TypeScript 7.1.2. The lint workspace uses the TypeScript 6.0.3 API required by the parser. The generated third-party notices matched the previous build byte for byte. Formatting, lint, type checking, 50 unit tests and the build passed. No rules were disabled. Playback reads the existing playhead ref when starting so changes on each animation frame do not restart audio.

The full local Playwright run passed all 27 tests. FFprobe matched stream dimensions, frame counts, durations and all 619 H.264 packet hashes and timestamps against the Step 1 files for both Evenes orientations, the Bangkok round trip and the Innsbruck–Prague road trip.

The [Step 2 run](https://github.com/alejanpa17/myTrips/actions/runs/51176510870) passed both jobs and skipped deployment.

## Step 3 · Source folders and imports

- [x] [`cd93a3a`](https://github.com/alejanpa17/myTrips/commit/cd93a3a943631f492faf9afacc04ee7b453849e8) · `refactor: organize source modules by responsibility` moves all 42 files with `git mv` into `app`, `ui`, `render`, `story`, `search`, `export`, `state`, `data` and `perf`. All eight unit test files stay beside their modules.
- [x] Map `@/` to `src/` in TypeScript and the Vite config shared by Vitest. Update cross-folder imports, Playwright, the HTML entry point, data scripts, Prettier exclusions and documentation links.
- [x] Check all moved files against Step 2 after normalizing paths and formatting. No logic changes or stale source paths were found.

Both workers moved with their callers. Their production bundles and the CSS matched Step 2 byte for byte. All 375 entries in the generated service worker cache list exist, including all ten built assets. The flag and region scripts reproduced the same 278 codes and 58 region IDs in the same order in a temporary directory. Their compact JSON differs only in whitespace. The flag atlas matched byte for byte.

Formatting, lint, type checking, 50 unit tests, the production build and all 27 Playwright tests passed locally. The browser suite took 3.1 minutes. Across all 17 regenerated MP4s, FFprobe confirmed identical dimensions, frame rates, frame counts, durations and all 1,823 encoded video packet hashes and timestamps against Step 2. The offline 1080p test matched the preview at all 20 sampled times.

The [Step 3 run](https://github.com/alejanpa17/myTrips/actions/runs/51181252482) passed both jobs and skipped deployment.

## Step 4 · Documentation and benchmark data

- [x] [`e280dc8`](https://github.com/alejanpa17/myTrips/commit/e280dc8c8389b1be05b07fac8e1a06ec7381c48e) · `docs: organize project guides and archive playback measurements` merges research with the visual audit and brings preview and export measurements into one dated history. Validation uses dates and describes generated files without linking to local outputs.
- [x] Document the source layout, storage, workers, render pipeline and frame timing in the [architecture guide](/docs/architecture.md).
- [x] Move 43 saved trials, their manifest, screenshot, matrix and summary from the ignored sample directory into the [benchmark archive](/docs/performance/data/). Keep new trials in the ignored `local/` subdirectory by default. No historical trials were rerun.
- [x] Verify both report defaults. The archive reproduced 14 complete cases and 7,447 intervals. The single music trial is stored separately from the medians. The regenerated summary adds zero defaults for three overlay counters absent from the source measurements.

The merged documents were moved with `git mv`. To follow their original names across the merges, use `git log --follow -M40% -- docs/performance.md` or the same command with `docs/research.md`.

The Markdown check covered eight files, 91 internal links including heading anchors and 50 distinct external URLs. All resolved. The NOAA credit points directly to the dataset page and retains the DOI as text. Formatting, lint, type checking, 50 unit tests, the production build and all 27 Playwright tests passed locally. The browser suite took 3.4 minutes. All 17 regenerated MP4s matched Step 3 in video dimensions, frame count, frame rate, duration and the hashes and timestamps of all 1,823 video packets.

The [Step 4 run](https://github.com/alejanpa17/myTrips/actions/runs/51184864229) passed both jobs and skipped deployment.

## Step 5 · Editor and renderer refactor

Each part uses the same reference that Step 4 passed. FFprobe compares dimensions, frame count, frame rate, duration and every H.264 packet hash and timestamp across 17 files. Playwright also checks preview pixels before encoding. The comparison covers video, with audio stream checks in the two Evenes tests.

### 5.1 · Editor

- [x] [`2847818`](https://github.com/alejanpa17/myTrips/commit/2847818b981b4e2adf6ed5abe25c791c05464086) · `refactor: split the editor and isolate playback state` passed formatting, lint, type checking, 50 unit tests, the production build and 27 browser tests (3.5 minutes). All 1,823 video packets matched.

The editor now separates studio setup, directory startup, playback, keyboard shortcuts, projects and export into hooks. The header, sidebar, destination list, player and dialogs have separate components. `App` is 79 lines, and the route panel is 209. Zustand holds transient playback data separately from the project options that participate in autosave and undo.

An additional Chromium check verified Space to play and pause, rate changes, single-frame seeking, undo and redo. An IndexedDB write counter confirmed playback did not save the project and a music option change did.

The [editor run](https://github.com/alejanpa17/myTrips/actions/runs/51188028840) passed both jobs and skipped deployment.

### 5.2 · Studio

- [x] [`8a0d4a3`](https://github.com/alejanpa17/myTrips/commit/8a0d4a3f08d19025901fce650484227b4bdf19f7) · `refactor: separate studio rendering and reuse route buffers` passed formatting, lint, type checking, 50 unit tests, the production build and 27 browser tests (3.5 minutes). All 1,823 video packets matched.

`createStudio` now coordinates seven [render modules](/docs/architecture.md#studio-resources) in 65 lines. The public methods and their call order are unchanged. The modules reuse the camera pose, geographic coordinates, route points and line buffers. Buffer growth and first-use caches still allocate. The existing timeline, story and Three.js internals also create temporary objects. No zero-allocation claim is made for the whole application.

A separate comparison with the previous studio checked 120 nonsequential seeks across flight, recorded road, helicopter, contrails, orbit and overview views. Positions and line styles matched for all 125,584 visible segments.

The [studio run](https://github.com/alejanpa17/myTrips/actions/runs/51189370326) passed both jobs and skipped deployment.

### 5.3 · Settings

- [x] [`64ae86e`](https://github.com/alejanpa17/myTrips/commit/64ae86e202374490aaa1ce94c0f6aea43b3b0f83) · `refactor: split motion and style controls into settings groups` passed formatting, lint, type checking, 50 unit tests, the production build and 27 browser tests (3.4 minutes). All 1,823 video packets matched.

`Look` now selects between [Motion](/src/ui/MotionSettings.tsx) and [Style](/src/ui/StyleSettings.tsx) in 13 lines. Each panel has six groups. Shared controls and option selectors live in [optionControls](/src/ui/optionControls.tsx).

A Chromium comparison with the previous panels captured 61 snapshots across the six themes, edits and both reset buttons. Markup, control values and underlying project options matched at every checkpoint.

The [settings run](https://github.com/alejanpa17/myTrips/actions/runs/51190380414) passed both jobs and skipped deployment.

### 5.4 · Story and timeline

- [x] `refactor: separate timeline phases and story drawing` passed formatting, lint, type checking, 50 unit tests, the production build and 27 browser tests (3.4 minutes). All 1,823 video packets matched.

The [phase samplers](/docs/architecture.md#story-phases) live in the timeline, which already determined the phase for both preview and export. The 60-line `story` function now coordinates drawing helpers inside a 206-line factory. The overview layout updates when the screen or title changes.

Compared with Step 4, all frame fields matched at 28,538 timestamps across 180 film configurations. Checks included exact boundaries and adjacent timestamps, zero-length intros and outros, repeated stops, roads and 24, 30 and 60 fps. A recording canvas stub captured identical bounds and 160,616 drawing commands over 1,440 checkpoints spanning four aspect ratios.

The only function over 250 lines in the application source is the existing 317-line [gazetteer lookup](/src/search/gazetteer.ts). Its indexing and ranking functions share worker-local search data. Changing that search implementation falls outside the four requested splits.

See the [branch runs](https://github.com/alejanpa17/myTrips/actions/workflows/pages.yml?query=branch%3Arefactor%2Frepo-cleanup) for browser results and the deployment guard on each revision.

## Remaining steps

- [ ] 6. Unit test gaps and coverage
- [ ] 7. Error recovery and data validation
- [ ] 8. Bundle size and offline loading
- [ ] 9. Repository weight
- [ ] 10. Accessibility
- [ ] 11. README, demo and repository metadata instructions
- [ ] Open the pull request for owner review after all steps pass.
