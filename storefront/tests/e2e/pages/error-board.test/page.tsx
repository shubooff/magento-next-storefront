import { Hole } from "@/components/shell/hole";
import { STATUS_MAIN } from "@/components/shell/status-frame";

import { ErrorBoardMessage } from "../error-message";
import { Broken } from "../failures";

// The canvas's "Error · desktop, with a failed region" (design/manifest.ts, spec 11; DS-10): the
// page-level error message (what app/[store]/(shop)/error.tsx renders) and, under the board's
// heading, a hole whose component fails at request time, so its error box is the real boundary's.
export default function ErrorBoardFixture() {
  return (
    <main data-template="error" className={STATUS_MAIN}>
      <ErrorBoardMessage />
      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">When only part of a page fails</h2>
        <div className="max-w-160">
          <Hole fallback={<p aria-busy="true">Loading</p>}>
            <Broken />
          </Hole>
        </div>
      </section>
    </main>
  );
}
