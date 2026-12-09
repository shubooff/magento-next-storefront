"use client";

import dynamic from "next/dynamic";
import { Suspense, useState } from "react";
import type { ReactNode } from "react";

import type { FaqItem } from "@/blocks/Faq/answer";

// Its own chunk (#277): the server Puck config reaches every block, so every route that renders CMS
// content would otherwise load the accordion's code (Base UI's, about 3.4 KB gzipped) whether or not
// a Faq is on it. next/dynamic preloads the chunk in the server's HTML; without `loading` it adds no
// Suspense boundary of its own.
const Accordion = dynamic(() =>
  import("@/blocks/Faq/accordion").then((module) => module.FaqAccordion),
);

/**
 * The Faq's accordion, its code loaded where a Faq is, and `frame` (the same questions without
 * client code, rendered by the server) until the accordion has hydrated or, on a client-side
 * navigation, mounted. The accordion is hidden until then (`accordion.tsx`): before it hydrates,
 * the frame's native `<details>` are what find-in-page and a text fragment open, and the accordion
 * takes over with the frame's open answer (#432). It is never shown out of date in the meantime.
 */
export function LazyFaq({ items, frame }: { items: readonly FaqItem[]; frame: ReactNode }) {
  const [ready, setReady] = useState(false);
  return (
    <>
      {ready ? null : frame}
      <Suspense fallback={null}>
        <Accordion items={items} ready={ready} onReady={setReady} />
      </Suspense>
    </>
  );
}
