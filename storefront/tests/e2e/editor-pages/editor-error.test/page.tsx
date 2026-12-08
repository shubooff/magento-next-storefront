import { connection } from "next/server";
import { Suspense } from "react";

// An error while an editor route renders reaches the (editor) group's own error.tsx (#260; spec 02,
// section 8). It throws while the time is before `until` (milliseconds since the epoch, from the
// query), so the boundary's retry after that renders the page; it keeps no state between requests.
// Only in the browser-test build, under the editor's route group.

async function FailsUntil({ searchParams }: { searchParams: Promise<{ until?: string }> }) {
  await connection();
  const until = Number((await searchParams).until ?? 0);
  if (Date.now() < until) throw new Error("Fixture: the editor route failed");
  return <p data-testid="editor-recovered">Recovered</p>;
}

export default function EditorErrorFixture({
  searchParams,
}: {
  searchParams: Promise<{ until?: string }>;
}) {
  return (
    <main data-template="editor-error-fixture" className="p-4">
      <h1 className="text-lg font-semibold">Editor error</h1>
      <Suspense fallback={null}>
        <FailsUntil searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
