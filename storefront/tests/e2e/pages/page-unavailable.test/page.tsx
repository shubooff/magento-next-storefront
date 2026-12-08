import { Suspense } from "react";

import { Unavailable } from "../failures";

export default function PageUnavailableFixture() {
  return (
    <main>
      <h1>Page unavailable</h1>
      <Suspense>
        <Unavailable />
      </Suspense>
    </main>
  );
}
