import { Hole } from "@/components/shell/hole";

import { Broken, CachedUnavailable, Fine, Unavailable } from "../failures";

function Skeleton() {
  return <p aria-busy="true" />;
}

export default function HolesFixture() {
  return (
    <main>
      <h1>Holes</h1>
      <section data-testid="unavailable">
        <Hole fallback={<Skeleton />}>
          <Unavailable />
        </Hole>
      </section>
      <section data-testid="cached-unavailable">
        <Hole fallback={<Skeleton />}>
          <CachedUnavailable />
        </Hole>
      </section>
      <section data-testid="broken">
        <Hole fallback={<Skeleton />}>
          <Broken />
        </Hole>
      </section>
      <section data-testid="healthy">
        <Hole fallback={<Skeleton />}>
          <Fine />
        </Hole>
      </section>
    </main>
  );
}
