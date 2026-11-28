import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildApplicationModel,
  buildInstrumentationPlan,
  checkProject,
  generateInstrumentationModule,
} from "@meshlytics/engine";
import type { RouteParamConfig } from "@meshlytics/schema";

const FIXTURE_ROOT = fileURLToPath(new URL("../fixtures/nextjs-app-router", import.meta.url));
const params: RouteParamConfig = { routeParams: true, queryParams: false, utmParams: true, referrer: true };
const tracked = ["/", "/pricing", "/dashboard/projects/[id]"];
const ignored = ["/about", "/blog/[...slug]"];

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "meshlytics-check-"));
  cpSync(FIXTURE_ROOT, root, { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** Simulates a committed `meshlytics instrument` run at this point in time. */
async function instrument(): Promise<string> {
  const model = await buildApplicationModel(root);
  return generateInstrumentationModule(buildInstrumentationPlan(model, tracked, params));
}

async function check(generatedModule: string) {
  return checkProject({
    model: await buildApplicationModel(root),
    trackedRoutes: tracked,
    ignoredRoutes: ignored,
    params,
    generatedModule,
    appDirRelative: "app",
  });
}

describe("meshlytics check on a real Next.js App Router project", () => {
  it("passes right after instrumenting", async () => {
    const result = await check(await instrument());
    expect(result.ok).toBe(true);
    expect(result.summary).toEqual({ discovered: 5, tracked: 3, ignored: 2 });
  });

  it("fails when a PR adds a page without deciding whether it is tracked", async () => {
    const committed = await instrument();
    mkdirSync(join(root, "app", "checkout", "confirm"), { recursive: true });
    writeFileSync(join(root, "app", "checkout", "confirm", "page.tsx"), "export default function P() { return null; }\n");

    const result = await check(committed);

    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([
      expect.objectContaining({ code: "undecided-route", file: "app/checkout/confirm/page.tsx" }),
    ]);
  });

  it("fails when a PR deletes a tracked page", async () => {
    const committed = await instrument();
    rmSync(join(root, "app", "pricing"), { recursive: true });

    const result = await check(committed);

    expect(result.issues.map((issue) => issue.code)).toEqual(["stale-tracked-route"]);
  });
});
