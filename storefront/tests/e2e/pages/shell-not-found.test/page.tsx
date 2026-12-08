import { Suspense } from "react";

import { orNotFound } from "@/components/shell/static-params";
import { orThrow, settle } from "@/lib/cache/failure";
import type { Settled } from "@/lib/cache/failure";
import { NotFoundError } from "@/lib/magento/not-found";

// A page whose entity read reports it missing in the build's prerender, with no connection(), the
// way a get* function settles a NotFoundError (lib/cache/failure.ts): stored as a real 404 rather
// than failing the build (tests/e2e/error-boundaries.spec.ts; D-077).

async function getGone(key: string): Promise<Settled<string>> {
  "use cache: remote";
  return settle(Promise.reject(new NotFoundError(`Fixture: no entity ${key}`)));
}

async function Content() {
  return <p>{await orNotFound("gone", async () => orThrow(await getGone("gone")))}</p>;
}

export default function ShellNotFoundFixture() {
  return (
    <main>
      <Suspense fallback={null}>
        <Content />
      </Suspense>
    </main>
  );
}
