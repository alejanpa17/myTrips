# Travel Wrapped refactor log

Work started from `main` at `57dc43e` on `refactor/repo-cleanup`. Each step stops for review before the next begins. The current commit is identified by its subject until its hash can be recorded in the next step.

## Step 1 · Browser tests in CI

- [x] [`7d152ba`](https://github.com/alejanpa17/myTrips/commit/7d152baebb6d9a9c916227175c2a5e6fa33221da) · `ci: gate Pages deployment on Playwright browser tests`
- [x] `ci: run AAC exports on macOS and split the full browser suite` · Follow-up after the first full CI run failed.
- [x] Run the smoke suite on branch pushes and pull requests into `main`. Run the full suite on manual dispatch and nightly. See the [suite definitions](../README.md#browser-checks-in-ci).
- [x] Keep reports and failure traces for seven days. Restrict Pages publishing to pushes on `main` that pass both jobs.
- [x] Include the road export in the full suite using the recorded 7,468-point route. The optional live request remains available locally.

TypeScript, 50 unit tests, the production build and all 27 browser tests passed locally. The [first push](https://github.com/alejanpa17/myTrips/actions/runs/51155187477) passed 14 smoke tests and skipped deployment. The [first full run](https://github.com/alejanpa17/myTrips/actions/runs/51155294124) passed 25 tests on Linux. Both Evenes tests waited nine minutes for a download. They require AAC encoding, which desktop Linux browsers lack. The follow-up runs those exports on macOS with the same audio, video and timing assertions, reports dialog errors immediately, and splits the other 25 tests across three Ubuntu runners.

No tests were quarantined. [Branch runs](https://github.com/alejanpa17/myTrips/actions/workflows/pages.yml?query=branch%3Arefactor%2Frepo-cleanup) record the browser results and deployment guard for each revision. Lint and formatting checks belong to Step 2.

## Remaining steps

- [ ] 2. Formatting and linting
- [ ] 3. Source folder moves and imports
- [ ] 4. Documentation layout and link checks
- [ ] 5. Component and renderer splits with export parity checks
- [ ] 6. Unit test gaps and coverage
- [ ] 7. Error recovery and data validation
- [ ] 8. Bundle size and offline loading
- [ ] 9. Repository weight
- [ ] 10. Accessibility
- [ ] 11. README, demo and repository metadata instructions
- [ ] Open the pull request for owner review after all steps pass.
