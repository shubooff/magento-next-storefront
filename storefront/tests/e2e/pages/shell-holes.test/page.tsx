import { Hole } from "@/components/shell/hole";

import { ShellFallback, ShellFine, ShellGraphQLError, ShellUnavailable } from "../failures";

// Holes in the static shell whose cached reads fail while the page is prerendered, at the build
// and on every revalidation (#189; tests/e2e/error-boundaries.spec.ts).

function Skeleton({ id }: { id: string }) {
  return <p aria-busy="true" data-testid={`${id}-fallback`} />;
}

export default function ShellHolesFixture() {
  return (
    <main>
      <h1>Shell holes</h1>
      <ShellFallback />
      <section data-testid="shell-unavailable">
        <Hole fallback={<Skeleton id="shell-unavailable" />}>
          <ShellUnavailable />
        </Hole>
      </section>
      <section data-testid="shell-graphql-error">
        <Hole fallback={<Skeleton id="shell-graphql-error" />}>
          <ShellGraphQLError />
        </Hole>
      </section>
      <section data-testid="shell-healthy">
        <Hole fallback={<Skeleton id="shell-healthy" />}>
          <ShellFine />
        </Hole>
      </section>
    </main>
  );
}
