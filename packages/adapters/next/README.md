# @meshlytics/next

Next.js App Router adapter for Meshlytics: sends a `page_view` on every
route or query string change.

```
npm install meshlytics @meshlytics/next
```

```tsx
// app/meshlytics-provider.tsx
"use client";

import { createClient } from "meshlytics";
import { MeshlyticsProvider } from "@meshlytics/next";
import { meshlyticsPlan } from "../meshlytics.instrumentation";

const meshlytics = createClient({ plan: meshlyticsPlan, endpoint: "/api/events" });

export function Analytics({ children }: { children: React.ReactNode }) {
  return <MeshlyticsProvider client={meshlytics}>{children}</MeshlyticsProvider>;
}
```

Render `<Analytics>` in your root layout. Create the client in a client
component: a client instance can't be passed from a server component.
Because the provider reads `useSearchParams()`, wrap it in a `<Suspense>`
boundary if your pages are statically rendered.

Part of [Meshlytics](https://github.com/advancedworkflow/meshlytics): open-source analytics instrumentation for modern web apps. Most apps install [`meshlytics`](https://www.npmjs.com/package/meshlytics) rather than this package directly.

## License

MIT
