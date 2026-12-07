# @meshlytics/react

Framework-agnostic React bindings for Meshlytics: a context provider plus
the `useTrack()` and `useMeshlytics()` hooks.

```
npm install meshlytics @meshlytics/react
```

```tsx
import { createClient } from "meshlytics";
import { MeshlyticsProvider, useTrack } from "@meshlytics/react";

const meshlytics = createClient({ endpoint: "/api/events" });

function App() {
  return (
    <MeshlyticsProvider client={meshlytics}>
      <SignupButton />
    </MeshlyticsProvider>
  );
}

function SignupButton() {
  const track = useTrack();
  return <button onClick={() => track("signup_clicked")}>Sign up</button>;
}
```

The provider sends a `page_view` on mount and on browser back/forward
(`trackPageviews={false}` turns that off).

Using React Router? Use [`@meshlytics/react-router`](https://www.npmjs.com/package/@meshlytics/react-router),
which also tracks page views on every navigation.

Part of [Meshlytics](https://github.com/advancedworkflow/meshlytics): open-source analytics instrumentation for modern web apps. Most apps install [`meshlytics`](https://www.npmjs.com/package/meshlytics) rather than this package directly.

## License

MIT
