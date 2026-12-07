import type { MeshEvent } from "@meshlytics/core";
import type { EventTransport } from "./types.js";

/** Kept in step with package.json by hand; sent so the API can tell SDK versions apart. */
export const SDK_VERSION = "0.0.1";
export const SDK_NAME = "@meshlytics/sdk";

export const DEFAULT_CLOUD_HOST = "https://api.meshlytics.dev";

/**
 * Browsers cap the total body of `keepalive` requests in flight at 64 KiB,
 * so batches sent while the page is being hidden stay well under that.
 */
const KEEPALIVE_BUDGET_BYTES = 60 * 1024;
/** The ingestion API accepts at most 100 events per batch. */
const MAX_EVENTS_PER_BATCH = 100;

export interface CloudTransportOptions {
  /** Public project key (`mk_live_...` or `mk_test_...`), shown in the dashboard. */
  projectKey: string;
  /** Base URL of the ingestion API. Defaults to Meshlytics Cloud. */
  host?: string;
  /** How long events are buffered before a batch is sent, in ms. Defaults to 1000. */
  flushIntervalMs?: number;
}

export interface CloudTransport extends EventTransport {
  /** Sends whatever is buffered now. Resolves once the request settles. */
  flush(): Promise<void>;
}

/**
 * Buffers events and POSTs them to Meshlytics Cloud (`POST /v1/batch`) in
 * batches. Pending events are flushed when the page is hidden, using a
 * `keepalive` request so they survive navigation away.
 */
export function createCloudTransport(options: CloudTransportOptions): CloudTransport {
  const url = `${(options.host ?? DEFAULT_CLOUD_HOST).replace(/\/+$/, "")}/v1/batch`;
  const flushIntervalMs = options.flushIntervalMs ?? 1000;
  const queue: MeshEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;

  function bodyFor(events: MeshEvent[]): string {
    return JSON.stringify({
      key: options.projectKey,
      sentAt: new Date().toISOString(),
      sdk: { name: SDK_NAME, version: SDK_VERSION },
      events,
    });
  }

  async function send(events: MeshEvent[], keepalive: boolean): Promise<void> {
    const body = bodyFor(events);
    // A keepalive request over budget would be refused outright: split it.
    if (keepalive && events.length > 1 && body.length > KEEPALIVE_BUDGET_BYTES) {
      const half = Math.ceil(events.length / 2);
      await Promise.all([send(events.slice(0, half), true), send(events.slice(half), true)]);
      return;
    }
    try {
      await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        keepalive,
      });
    } catch {
      // Analytics must never break the host app; a lost batch is acceptable.
    }
  }

  function flushNow(keepalive: boolean): Promise<void> {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    const sends: Promise<void>[] = [];
    while (queue.length > 0) {
      sends.push(send(queue.splice(0, MAX_EVENTS_PER_BATCH), keepalive));
    }
    return Promise.all(sends).then(() => undefined);
  }

  if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") void flushNow(true);
    });
  }

  const transport = ((event: MeshEvent) => {
    queue.push(event);
    if (queue.length >= MAX_EVENTS_PER_BATCH) {
      void flushNow(false);
    } else if (timer === undefined) {
      timer = setTimeout(() => void flushNow(false), flushIntervalMs);
    }
  }) as CloudTransport;
  transport.flush = () => flushNow(false);
  return transport;
}
