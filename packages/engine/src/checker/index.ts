import type { ApplicationModel, Route, RouteParamConfig } from "@meshlytics/schema";
import { generateInstrumentationModule } from "../generator/index.js";
import { buildInstrumentationPlan } from "../planner/index.js";

export type CheckIssueCode =
  | "no-routes"
  | "undecided-route"
  | "stale-tracked-route"
  | "stale-ignored-route"
  | "conflicting-route"
  | "missing-generated-file"
  | "outdated-generated-file";

export interface CheckIssue {
  code: CheckIssueCode;
  message: string;
  /** The route the issue is about, when there is one. */
  route?: string;
  /** Source file the issue points at (project-relative), for CI annotations. */
  file?: string;
}

export interface CheckInput {
  /** Fresh discovery of the project, never the cached scan. */
  model: ApplicationModel;
  trackedRoutes: string[];
  ignoredRoutes: string[];
  params: RouteParamConfig;
  /** Current content of the generated module, or `null` if it doesn't exist. */
  generatedModule: string | null;
  /** Project-relative path of the app directory, to point annotations at page files. */
  appDirRelative?: string;
  /** Project-relative paths used in messages and annotations. */
  configFile?: string;
  generatedFile?: string;
}

export interface CheckResult {
  ok: boolean;
  issues: CheckIssue[];
  summary: { discovered: number; tracked: number; ignored: number };
}

/** `generatedAt` changes on every run; it must not count as drift. */
function withoutTimestamp(code: string): string {
  return code
    .replace(/\r\n/g, "\n")
    .replace(/^[ \t]*generatedAt: .*$/m, "")
    .trim();
}

function pageFile(route: Route, appDirRelative: string | undefined): string {
  return appDirRelative ? `${appDirRelative.replace(/\/$/, "")}/${route.file}` : route.file;
}

/**
 * Verifies that the tracking plan still matches the code, so analytics
 * can't silently drift:
 *
 * - every discovered route is an explicit decision (tracked or ignored);
 * - the config doesn't reference routes that no longer exist;
 * - the generated module is what `meshlytics instrument` would produce now.
 */
export function checkProject(input: CheckInput): CheckResult {
  const configFile = input.configFile ?? "meshlytics.config.json";
  const generatedFile = input.generatedFile ?? "meshlytics.instrumentation.ts";
  const { routes } = input.model;
  const discovered = new Set(routes.map((route) => route.path));
  const tracked = new Set(input.trackedRoutes);
  const ignored = new Set(input.ignoredRoutes);
  const issues: CheckIssue[] = [];

  if (routes.length === 0) {
    issues.push({
      code: "no-routes",
      message:
        input.model.framework === "unknown"
          ? "No supported framework detected: run `meshlytics check` from your app's root."
          : "No routes discovered: run `meshlytics check` from your app's root.",
    });
  }

  for (const route of routes) {
    const isTracked = tracked.has(route.path);
    const isIgnored = ignored.has(route.path);
    if (isTracked && isIgnored) {
      issues.push({
        code: "conflicting-route",
        route: route.path,
        file: configFile,
        message: `${route.path} is in both trackedRoutes and ignoredRoutes: keep it in one.`,
      });
    } else if (!isTracked && !isIgnored) {
      issues.push({
        code: "undecided-route",
        route: route.path,
        file: pageFile(route, input.appDirRelative),
        message: `${route.path} is neither tracked nor ignored: add it to trackedRoutes or ignoredRoutes in ${configFile}.`,
      });
    }
  }

  for (const path of input.trackedRoutes) {
    if (!discovered.has(path)) {
      issues.push({
        code: "stale-tracked-route",
        route: path,
        file: configFile,
        message: `${path} is in trackedRoutes but no longer exists in the app: remove or rename it.`,
      });
    }
  }
  for (const path of input.ignoredRoutes) {
    if (!discovered.has(path)) {
      issues.push({
        code: "stale-ignored-route",
        route: path,
        file: configFile,
        message: `${path} is in ignoredRoutes but no longer exists in the app: remove it.`,
      });
    }
  }

  // Only compare the generated module once the config itself is sound,
  // otherwise every config issue would also show up as "outdated".
  if (issues.length === 0) {
    if (input.generatedModule === null) {
      issues.push({
        code: "missing-generated-file",
        file: generatedFile,
        message: `${generatedFile} is missing: run \`meshlytics instrument\` and commit it.`,
      });
    } else {
      const plan = buildInstrumentationPlan(input.model, input.trackedRoutes, input.params);
      const expected = generateInstrumentationModule(plan);
      if (withoutTimestamp(expected) !== withoutTimestamp(input.generatedModule)) {
        issues.push({
          code: "outdated-generated-file",
          file: generatedFile,
          message: `${generatedFile} doesn't match the code and ${configFile}: run \`meshlytics instrument\` and commit the result.`,
        });
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    summary: {
      discovered: routes.length,
      tracked: routes.filter((route) => tracked.has(route.path)).length,
      ignored: routes.filter((route) => ignored.has(route.path)).length,
    },
  };
}
