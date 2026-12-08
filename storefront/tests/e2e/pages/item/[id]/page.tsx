import { Hole } from "@/components/shell/hole";

type Params = Promise<{ id: string }>;

// One prerendered param: a route with dynamic params needs at least one (as x-product does).
export function generateStaticParams() {
  return [{ id: "__placeholder__" }];
}

// URL data: not in the shared App Shell, resolved by a full (per-link) prefetch.
async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  return <p data-testid="detail">Detail {id}</p>;
}

function DetailSkeleton() {
  return <p aria-busy="true" data-testid="detail-skeleton" />;
}

export default function ItemFixture({ params }: { params: Params }) {
  return (
    <main>
      <h1>Item page</h1>
      <Hole fallback={<DetailSkeleton />}>
        <Detail params={params} />
      </Hole>
    </main>
  );
}
