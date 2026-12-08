import { Suspense } from "react";

import { Broken } from "../failures";

// A failure outside any Hole reaches the route group's error.tsx.
export default function PageErrorFixture() {
  return (
    <main>
      <h1>Page error</h1>
      <Suspense>
        <Broken />
      </Suspense>
    </main>
  );
}
