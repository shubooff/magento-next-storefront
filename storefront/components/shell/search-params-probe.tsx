import { Suspense } from "react";

async function Probe({ searchParams }: { searchParams: Promise<unknown> }) {
  await searchParams;
  return null;
}

/**
 * Renders nothing, but makes the page depend on its query string. Without it the client router
 * reuses a static page for every query string, and the proxy's rewrite to the refine view never
 * runs (spec 02, section 7). For the default category view only.
 */
export function SearchParamsProbe({ searchParams }: { searchParams: Promise<unknown> }) {
  return (
    <Suspense fallback={null}>
      <Probe searchParams={searchParams} />
    </Suspense>
  );
}
