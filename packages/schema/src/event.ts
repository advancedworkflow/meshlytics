import { z } from "zod";

/**
 * The shape of an event once it leaves the SDK, regardless of who
 * defined it (built-in instrumentation or a custom `track()` call).
 */
export const MeshEventSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  timestamp: z.string().datetime(),
  route: z.string().optional(),
  routeParams: z.record(z.string(), z.string()).optional(),
  queryParams: z.record(z.string(), z.string()).optional(),
  utm: z
    .object({
      source: z.string().optional(),
      medium: z.string().optional(),
      campaign: z.string().optional(),
      term: z.string().optional(),
      content: z.string().optional(),
    })
    .optional(),
  referrer: z.string().optional(),
  properties: z.record(z.string(), z.unknown()).optional(),
  sessionId: z.string().optional(),
  anonymousId: z.string().optional(),
  userId: z.string().optional(),
});
export type MeshEvent = z.infer<typeof MeshEventSchema>;

export function parseMeshEvent(input: unknown): MeshEvent {
  return MeshEventSchema.parse(input);
}
