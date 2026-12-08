import { connection } from "next/server";
import { Suspense } from "react";

// The static-shell helper's own fixture (tests/e2e/shell/static-shell-helper.spec.ts; D-061). The
// root, the HTML outside every Suspense boundary, holds more than 12.8 KB, so React writes the prerendered boundary's content (over 500 bytes)
// out of place, hidden until its script runs (#170). The request-time boundary is resumed per request.

const FILLER = Array.from({ length: 600 }, (_, index) => `Filler line ${index + 1}`);
const ITEMS = Array.from({ length: 30 }, (_, index) => `Prerendered item ${index + 1}`);

async function Prerendered() {
  await Promise.resolve();
  return (
    <ul data-testid="prerendered">
      {ITEMS.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

async function RequestTime() {
  await connection();
  return <p data-testid="request-time">Request time</p>;
}

export default function ShellFixture() {
  return (
    <main>
      <h1>Shell</h1>
      <ol data-testid="filler">
        {FILLER.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      <Suspense fallback={<p aria-busy="true" data-testid="prerendered-fallback" />}>
        <Prerendered />
      </Suspense>
      <Suspense fallback={<p aria-busy="true" data-testid="request-time-fallback" />}>
        <RequestTime />
      </Suspense>
    </main>
  );
}
