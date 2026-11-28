import { describe, expect, it } from "vitest";
import type { ApplicationModel, RouteParamConfig } from "@meshlytics/schema";
import { buildInstrumentationPlan } from "../planner/index.js";
import { generateInstrumentationModule } from "../generator/index.js";
import { checkProject, type CheckInput } from "./index.js";

const params: RouteParamConfig = { routeParams: true, queryParams: false, utmParams: true, referrer: true };

function model(...paths: string[]): ApplicationModel {
  return {
    framework: "next",
    router: "app",
    typescript: true,
    rootDir: "/project",
    routes: paths.map((path) => ({
      path,
      file: path === "/" ? "page.tsx" : `${path.slice(1)}/page.tsx`,
      dynamicSegments: [],
    })),
  };
}

/** What `meshlytics instrument` would have written for this model and selection. */
function generated(app: ApplicationModel, tracked: string[], routeParams = params): string {
  return generateInstrumentationModule(buildInstrumentationPlan(app, tracked, routeParams));
}

function input(overrides: Partial<CheckInput> & Pick<CheckInput, "model">): CheckInput {
  const trackedRoutes = overrides.trackedRoutes ?? [];
  return {
    trackedRoutes,
    ignoredRoutes: [],
    params,
    generatedModule: generated(overrides.model, trackedRoutes, overrides.params ?? params),
    appDirRelative: "app",
    ...overrides,
  };
}

const codes = (result: ReturnType<typeof checkProject>) => result.issues.map((issue) => issue.code);

describe("checkProject", () => {
  it("passes when every route is decided and the generated file is current", () => {
    const app = model("/", "/pricing", "/admin");
    const result = checkProject(input({ model: app, trackedRoutes: ["/", "/pricing"], ignoredRoutes: ["/admin"] }));

    expect(result).toEqual({ ok: true, issues: [], summary: { discovered: 3, tracked: 2, ignored: 1 } });
  });

  it("ignores the generatedAt timestamp and line endings", () => {
    const app = model("/");
    const later = generated(app, ["/"])
      .replace(/generatedAt: ".*"/, 'generatedAt: "2030-01-01T00:00:00.000Z"')
      .replace(/\n/g, "\r\n");

    expect(checkProject(input({ model: app, trackedRoutes: ["/"], generatedModule: later })).ok).toBe(true);
  });

  it("flags a new page nobody decided about, pointing at its file", () => {
    const before = model("/");
    const after = model("/", "/checkout/confirm");
    const result = checkProject(
      input({ model: after, trackedRoutes: ["/"], generatedModule: generated(before, ["/"]) }),
    );

    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      expect.objectContaining({
        code: "undecided-route",
        route: "/checkout/confirm",
        file: "app/checkout/confirm/page.tsx",
      }),
    ]);
  });

  it("flags tracked and ignored routes that no longer exist", () => {
    const app = model("/");
    const result = checkProject(
      input({ model: app, trackedRoutes: ["/", "/old-pricing"], ignoredRoutes: ["/old-admin"] }),
    );

    expect(codes(result)).toEqual(["stale-tracked-route", "stale-ignored-route"]);
    expect(result.issues.map((issue) => issue.route)).toEqual(["/old-pricing", "/old-admin"]);
  });

  it("flags a route that is both tracked and ignored", () => {
    const app = model("/");
    expect(codes(checkProject(input({ model: app, trackedRoutes: ["/"], ignoredRoutes: ["/"] })))).toEqual([
      "conflicting-route",
    ]);
  });

  it("flags a missing generated file", () => {
    const app = model("/");
    expect(codes(checkProject(input({ model: app, trackedRoutes: ["/"], generatedModule: null })))).toEqual([
      "missing-generated-file",
    ]);
  });

  it("flags a generated file that wasn't regenerated after the config changed", () => {
    const app = model("/", "/pricing");
    const stale = generated(app, ["/"]);

    const result = checkProject(
      input({ model: app, trackedRoutes: ["/", "/pricing"], generatedModule: stale }),
    );
    expect(codes(result)).toEqual(["outdated-generated-file"]);
  });

  it("flags a parameter change that wasn't regenerated", () => {
    const app = model("/");
    const stale = generated(app, ["/"], params);

    const result = checkProject(
      input({ model: app, trackedRoutes: ["/"], params: { ...params, queryParams: true }, generatedModule: stale }),
    );
    expect(codes(result)).toEqual(["outdated-generated-file"]);
  });

  it("flags a hand-edited generated file", () => {
    const app = model("/");
    const edited = generated(app, ["/"]).replace("queryParams: false", "queryParams: true");

    expect(codes(checkProject(input({ model: app, trackedRoutes: ["/"], generatedModule: edited })))).toEqual([
      "outdated-generated-file",
    ]);
  });

  it("reports config problems without also reporting the generated file as outdated", () => {
    const app = model("/", "/new");
    const result = checkProject(input({ model: app, trackedRoutes: ["/"], generatedModule: generated(model("/"), ["/"]) }));

    expect(codes(result)).toEqual(["undecided-route"]);
  });

  it("fails when no routes are discovered, so CI can't pass from the wrong directory", () => {
    const empty: ApplicationModel = { ...model(), framework: "unknown", router: "unknown" };
    const result = checkProject(input({ model: empty, generatedModule: null }));

    expect(codes(result)).toEqual(["no-routes"]);
    expect(result.issues[0]!.message).toMatch(/No supported framework/);
  });
});
