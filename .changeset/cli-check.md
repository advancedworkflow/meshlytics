---
"@meshlytics/engine": minor
"meshlytics": minor
---

Add `meshlytics check`, which fails in CI when the tracking plan drifts from the code.

It reports routes that are neither tracked nor ignored, config entries for routes that no longer exist, routes listed as both, and a generated `meshlytics.instrumentation.ts` that is missing or doesn't match what `meshlytics instrument` would produce now. On GitHub Actions, each problem is also emitted as an annotation on the file involved.

`meshlytics.config.json` gains `ignoredRoutes`, so leaving a route untracked is an explicit decision. `inspect` marks undecided routes, and `instrument --all` now records its selection in the config (from a fresh discovery rather than the cached scan) so `check` agrees with what was generated.

The check logic is exported from `@meshlytics/engine` as `checkProject` for use in other tools.
