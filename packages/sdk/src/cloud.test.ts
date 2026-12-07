import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeshEvent } from "@meshlytics/core";
import { createCloudTransport, SDK_NAME, SDK_VERSION } from "./cloud.js";
import { createClient } from "./client.js";

const KEY = "mk_test_abcdefghijklmnopqrstuvwx";

function event(n: number): MeshEvent {
  return {
    id: `6f1c2a4e-8b0d-4e7a-9c55-${n.toString().padStart(12, "0")}`,
    name: "page_view",
    timestamp: "2026-09-06T12:00:00.000Z",
    route: "/",
  };
}

describe("createCloudTransport", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202 });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("buffers events and sends them as one batch after the flush interval", async () => {
    const transport = createCloudTransport({ projectKey: KEY, host: "http://localhost:8787/" });
    transport(event(1));
    transport(event(2));
    expect(fetchMock).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("http://localhost:8787/v1/batch");
    expect(init.method).toBe("POST");
    const body = JSON.parse(init.body);
    expect(body.key).toBe(KEY);
    expect(body.sdk).toEqual({ name: SDK_NAME, version: SDK_VERSION });
    expect(() => new Date(body.sentAt).toISOString()).not.toThrow();
    expect(body.events).toEqual([event(1), event(2)]);
  });

  it("defaults to the hosted API", async () => {
    const transport = createCloudTransport({ projectKey: KEY });
    transport(event(1));
    await transport.flush();
    expect(fetchMock.mock.calls[0]![0]).toBe("https://api.meshlytics.dev/v1/batch");
  });

  it("sends at once when a batch reaches 100 events, and never more than 100 per request", async () => {
    const transport = createCloudTransport({ projectKey: KEY });
    for (let i = 0; i < 150; i++) transport(event(i));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).events).toHaveLength(100);

    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body).events).toHaveLength(50);
  });

  it("does nothing when flushed with an empty buffer", async () => {
    await createCloudTransport({ projectKey: KEY }).flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("swallows network errors so analytics never breaks the app", async () => {
    fetchMock.mockRejectedValue(new Error("network down"));
    const transport = createCloudTransport({ projectKey: KEY });
    transport(event(1));
    await expect(transport.flush()).resolves.toBeUndefined();
  });
});

describe("createClient({ projectKey })", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sends events to Meshlytics Cloud at the given host", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    const client = createClient({ projectKey: KEY, host: "http://localhost:8787" });
    client.track("signup");
    await vi.advanceTimersByTimeAsync(1000);

    expect(fetchMock.mock.calls[0]![0]).toBe("http://localhost:8787/v1/batch");
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.events[0].name).toBe("signup");
  });

  it("prefers an explicit transport over the project key", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const transport = vi.fn();
    createClient({ projectKey: KEY, transport }).track("signup");
    expect(transport).toHaveBeenCalledTimes(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
