import { connection } from "next/server";
import { Suspense } from "react";

import { env } from "@/lib/config/env";

import { FieldsCanvas } from "../fields-canvas";

// The editor's custom fields on one data-driven test block (spec 04, section 4.5; task P3-7): Puck
// with a test config, and the tree Puck holds shown as JSON, so a test reads exactly what a save would
// send. Only in the browser-test build, under the editor's route group. Puck renders at request time
// only, as on the editor page: it draws random IDs while rendering.

async function Canvas() {
  await connection();
  return <FieldsCanvas mediaOrigin={env.magentoMediaOrigin} />;
}

export default function FieldsFixture() {
  return (
    <main data-template="editor-fields-fixture" className="p-4">
      <h1 className="text-lg font-semibold">Editor fields</h1>
      <Suspense fallback={null}>
        <Canvas />
      </Suspense>
    </main>
  );
}
