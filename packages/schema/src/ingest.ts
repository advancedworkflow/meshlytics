import { z } from "zod";
import { MeshEventSchema, type MeshEvent } from "./event.js";

/**
 * The contract between the SDK and the Meshlytics Cloud ingestion API
 * (`POST /v1/batch`). Both sides import these schemas, so a format change
 * is a new version of this package, never a silent drift between them.
 */

/** Limits the ingestion API enforces. The HTTP body cap is checked before parsing. */
export const INGEST_LIMITS = {
  /** Events per batch. */
  maxEventsPerBatch: 100,
  /** Request body, in bytes. */
  maxBatchBytes: 512 * 1024,
  /** Characters in an event name. */
  maxNameLength: 200,
  /** Serialized `properties`, in bytes (UTF-8). */
  maxPropertiesBytes: 32 * 1024,
  /** Top-level keys in `properties`. */
  maxPropertiesKeys: 50,
  /** Nesting depth of `properties` (the object itself is depth 1). */
  maxPropertiesDepth: 3,
} as const;

/**
 * A public, write-only project key: `mk_live_` (production) or `mk_test_`
 * (separate data, excluded from quotas) followed by 24 base62 characters.
 * It is meant to ship in client code; it never grants read access.
 */
export const ProjectKeySchema = z
  .string()
  .regex(/^mk_(live|test)_[A-Za-z0-9]{24}$/, "Not a Meshlytics project key");
export type ProjectKey = z.infer<typeof ProjectKeySchema>;

export function isProjectKey(value: unknown): value is ProjectKey {
  return ProjectKeySchema.safeParse(value).success;
}

/** The environment encoded in a project key, or undefined if it isn't one. */
export function projectKeyMode(value: unknown): "live" | "test" | undefined {
  if (!isProjectKey(value)) return undefined;
  return value.startsWith("mk_live_") ? "live" : "test";
}

function depthOf(value: unknown): number {
  if (value === null || typeof value !== "object") return 0;
  const children = Array.isArray(value) ? value : Object.values(value);
  return 1 + children.reduce<number>((max, child) => Math.max(max, depthOf(child)), 0);
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

// Control characters (C0, DEL, C1) would corrupt dashboards and logs.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/;

/** One event as the ingestion API accepts it: a `MeshEvent` within the limits above. */
export const IngestEventSchema = MeshEventSchema.extend({
  name: z
    .string()
    .min(1, "name_empty")
    .max(INGEST_LIMITS.maxNameLength, "name_too_long")
    .refine((name) => !CONTROL_CHARS.test(name), "name_invalid_characters"),
  properties: z
    .record(z.string(), z.unknown())
    .superRefine((properties, ctx) => {
      if (Object.keys(properties).length > INGEST_LIMITS.maxPropertiesKeys) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "properties_too_many_keys" });
      }
      if (depthOf(properties) > INGEST_LIMITS.maxPropertiesDepth) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "properties_too_deep" });
      }
      let serialized: string | undefined;
      try {
        serialized = JSON.stringify(properties);
      } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "properties_not_serializable" });
      }
      if (serialized !== undefined && utf8Bytes(serialized) > INGEST_LIMITS.maxPropertiesBytes) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "properties_too_large" });
      }
    })
    .optional(),
});
export type IngestEvent = z.infer<typeof IngestEventSchema>;

/**
 * The batch envelope. Events are checked one by one by `parseIngestBatch`,
 * so a single bad event never makes the server drop the whole batch.
 */
export const IngestBatchSchema = z.object({
  key: ProjectKeySchema,
  /** When the SDK sent the batch, by the client's clock; used to correct clock skew. */
  sentAt: z.string().datetime(),
  sdk: z.object({
    name: z.string().min(1).max(50),
    version: z.string().min(1).max(50),
  }),
  events: z.array(z.unknown()).min(1).max(INGEST_LIMITS.maxEventsPerBatch),
});
export type IngestBatch = Omit<z.infer<typeof IngestBatchSchema>, "events"> & {
  events: MeshEvent[];
};

/** Why one event of a batch was rejected. Returned to the SDK in the `202` response. */
export interface IngestRejection {
  index: number;
  reason: string;
}

export type ParsedIngestBatch =
  | {
      ok: true;
      batch: Omit<IngestBatch, "events">;
      events: IngestEvent[];
      rejected: IngestRejection[];
    }
  | { ok: false; error: z.ZodError };

const FIELD_REASONS: Record<string, string> = {
  id: "invalid_id",
  timestamp: "invalid_timestamp",
  name: "invalid_name",
  properties: "invalid_properties",
};

function reasonFor(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return "invalid_event";
  // Our own refinements carry a ready-made reason as their message.
  if (/^[a-z]+(_[a-z]+)+$/.test(issue.message)) return issue.message;
  const field = issue.path[0];
  return (typeof field === "string" && FIELD_REASONS[field]) || "invalid_event";
}

/**
 * Validates a batch: the envelope must be valid as a whole (`ok: false`
 * otherwise, which the API answers with `400`), then each event is
 * accepted or rejected on its own, keeping its index in the batch.
 */
export function parseIngestBatch(input: unknown): ParsedIngestBatch {
  const envelope = IngestBatchSchema.safeParse(input);
  if (!envelope.success) return { ok: false, error: envelope.error };

  const { events: raw, ...batch } = envelope.data;
  const events: IngestEvent[] = [];
  const rejected: IngestRejection[] = [];
  raw.forEach((candidate, index) => {
    const parsed = IngestEventSchema.safeParse(candidate);
    if (parsed.success) events.push(parsed.data);
    else rejected.push({ index, reason: reasonFor(parsed.error) });
  });
  return { ok: true, batch, events, rejected };
}
