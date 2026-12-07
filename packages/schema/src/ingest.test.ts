import { describe, expect, it } from "vitest";
import {
  INGEST_LIMITS,
  isProjectKey,
  parseIngestBatch,
  projectKeyMode,
} from "./index.js";

const KEY = "mk_live_7Hq2Lx9Vb4Rt1Np8Kd3Wz6Ys";

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: "6f1c2a4e-8b0d-4e7a-9c55-1d2e3f4a5b6c",
    name: "page_view",
    timestamp: "2026-11-16T14:02:11.000Z",
    route: "/dashboard/projects/[id]",
    routeParams: { id: "42" },
    ...overrides,
  };
}

function batch(events: unknown[], overrides: Record<string, unknown> = {}) {
  return {
    key: KEY,
    sentAt: "2026-11-16T14:02:13.120Z",
    sdk: { name: "meshlytics", version: "0.2.0" },
    events,
    ...overrides,
  };
}

describe("project keys", () => {
  it("accepts live and test keys and reports their mode", () => {
    expect(isProjectKey(KEY)).toBe(true);
    expect(projectKeyMode(KEY)).toBe("live");
    expect(projectKeyMode("mk_test_7Hq2Lx9Vb4Rt1Np8Kd3Wz6Ys")).toBe("test");
  });

  it("rejects anything else", () => {
    for (const bad of ["mk_live_short", "mk_prod_7Hq2Lx9Vb4Rt1Np8Kd3Wz6Ys", "mk_live_7Hq2Lx9Vb4Rt1Np8Kd3Wz6Y!", "", 42]) {
      expect(isProjectKey(bad)).toBe(false);
      expect(projectKeyMode(bad)).toBeUndefined();
    }
  });
});

describe("parseIngestBatch", () => {
  it("accepts a valid batch and keeps the envelope apart from the events", () => {
    const result = parseIngestBatch(batch([event()]));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.batch).toEqual({
      key: KEY,
      sentAt: "2026-11-16T14:02:13.120Z",
      sdk: { name: "meshlytics", version: "0.2.0" },
    });
    expect(result.events).toHaveLength(1);
    expect(result.rejected).toEqual([]);
  });

  it("rejects the whole batch when the envelope is invalid", () => {
    expect(parseIngestBatch(batch([event()], { key: "pk_123" })).ok).toBe(false);
    expect(parseIngestBatch(batch([])).ok).toBe(false);
    expect(parseIngestBatch(batch(Array.from({ length: INGEST_LIMITS.maxEventsPerBatch + 1 }, () => event()))).ok).toBe(false);
    expect(parseIngestBatch("not json").ok).toBe(false);
  });

  it("rejects bad events one by one, keeping their index, and accepts the rest", () => {
    const result = parseIngestBatch(
      batch([
        event(),
        event({ id: "not-a-uuid" }),
        event({ name: "x".repeat(INGEST_LIMITS.maxNameLength + 1) }),
        event({ timestamp: "yesterday" }),
        event({ name: "checkout started" }),
      ]),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.events.map((e) => e.name)).toEqual(["page_view", "checkout started"]);
    expect(result.rejected).toEqual([
      { index: 1, reason: "invalid_id" },
      { index: 2, reason: "name_too_long" },
      { index: 3, reason: "invalid_timestamp" },
    ]);
  });

  it("rejects names that are empty or contain control characters", () => {
    const result = parseIngestBatch(batch([event({ name: "" }), event({ name: "a\nb" })]));
    if (!result.ok) throw new Error("envelope should be valid");
    expect(result.rejected.map((r) => r.reason)).toEqual(["name_empty", "name_invalid_characters"]);
  });

  it("enforces the properties limits", () => {
    const tooManyKeys = Object.fromEntries(
      Array.from({ length: INGEST_LIMITS.maxPropertiesKeys + 1 }, (_, i) => [`k${i}`, i]),
    );
    const tooDeep = { a: { b: { c: { d: 1 } } } };
    const tooLarge = { blob: "x".repeat(INGEST_LIMITS.maxPropertiesBytes) };
    const deepEnough = { a: { b: { c: 1 } } };

    const result = parseIngestBatch(
      batch([
        event({ properties: tooManyKeys }),
        event({ properties: tooDeep }),
        event({ properties: tooLarge }),
        event({ properties: deepEnough }),
      ]),
    );
    if (!result.ok) throw new Error("envelope should be valid");
    expect(result.rejected).toEqual([
      { index: 0, reason: "properties_too_many_keys" },
      { index: 1, reason: "properties_too_deep" },
      { index: 2, reason: "properties_too_large" },
    ]);
    expect(result.events).toHaveLength(1);
  });

  it("drops unknown fields instead of storing them", () => {
    const result = parseIngestBatch(batch([event({ ip: "1.2.3.4" })]));
    if (!result.ok) throw new Error("envelope should be valid");
    expect(result.events[0]).not.toHaveProperty("ip");
  });
});
