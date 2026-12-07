---
"@meshlytics/core": minor
"@meshlytics/schema": minor
"@meshlytics/sdk": minor
---

Send events to the hosted Meshlytics dashboard: `createClient({ projectKey })`
batches events to its ingestion API (`POST /v1/batch`, contract in
`@meshlytics/schema`). Every event now carries a UUID `id` so retried sends
can be deduplicated.
