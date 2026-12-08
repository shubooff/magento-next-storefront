"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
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
 * The Faq's accordion, its code loaded where a Faq is. Until it is there, `frame` (the same
 * questions without client code, rendered by the server): on a client-side navigation until the
 * code has loaded, and in the server's HTML, which has the accordion out of place for React to swap
 * in a moment later (what the browser reveals meanwhile: `frame.tsx`, #432).
 */
export function LazyFaq({ items, frame }: { items: readonly FaqItem[]; frame: ReactNode }) {
  return (
    <Suspense fallback={frame}>
      <Accordion items={items} />
    </Suspense>
  );
}
