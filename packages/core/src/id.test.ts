import { afterEach, describe, expect, it, vi } from "vitest";
import { generateAnonymousId, generateEventId, generateId, generateSessionId } from "./id.js";

describe("generateId", () => {
  it("returns a non-empty string with no prefix", () => {
    const id = generateId();
    expect(typeof id).toBe("string");
    expect(id.length).toBeGreaterThan(0);
    expect(id).not.toContain("_");
  });

  it("prefixes the id with an underscore separator", () => {
    const id = generateId("evt");
    expect(id.startsWith("evt_")).toBe(true);
  });

  it("generates unique values across calls", () => {
    const ids = new Set(Array.from({ length: 100 }, () => generateId()));
    expect(ids.size).toBe(100);
  });
});

describe("generateSessionId", () => {
  it("is prefixed with ses_", () => {
    expect(generateSessionId().startsWith("ses_")).toBe(true);
  });
});

describe("generateAnonymousId", () => {
  it("is prefixed with anon_", () => {
    expect(generateAnonymousId().startsWith("anon_")).toBe(true);
  });
});

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe("generateEventId", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("returns a UUID v4", () => {
    expect(generateEventId()).toMatch(UUID_V4);
  });

  it("still returns a UUID v4 without crypto.randomUUID", () => {
    vi.stubGlobal("crypto", { getRandomValues: (bytes: Uint8Array) => bytes.fill(255) });
    expect(generateEventId()).toMatch(UUID_V4);
  });

  it("still returns a UUID v4 with no crypto at all", () => {
    vi.stubGlobal("crypto", undefined);
    const ids = new Set(Array.from({ length: 50 }, () => generateEventId()));
    for (const id of ids) expect(id).toMatch(UUID_V4);
    expect(ids.size).toBe(50);
  });
});
