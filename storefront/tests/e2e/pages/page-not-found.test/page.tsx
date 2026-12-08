import { Suspense } from "react";

import { CachedNotFound } from "../failures";

export default function PageNotFoundFixture() {
  return (
    <main>
      <h1>Page not found fixture</h1>
      <Suspense>
        <CachedNotFound />
      </Suspense>
    </main>
  );
}
