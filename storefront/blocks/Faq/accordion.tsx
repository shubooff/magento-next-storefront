import { useLayoutEffect, useRef, useState } from "react";

import { Answer } from "@/blocks/Faq/answer";
import type { FaqItem } from "@/blocks/Faq/answer";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

/**
 * The questions as the design system's accordion (the CmsPage boards, DS-11): each question a
 * heading around its button, the first open, one open at a time. Closed answers stay in the HTML
 * (`hidden="until-found"`), so search engines and find-in-page see them. Its own chunk, loaded where
 * a Faq is (`lazy.tsx`, #277).
 *
 * Until it has hydrated (or mounted), the frame before it is shown and the accordion is not (#432).
 * Its server HTML could not take the frame's place: React writes a closed answer's `hidden` as a
 * boolean, which the browser never searches (Base UI makes it `until-found` once hydrated), and it
 * writes the accordion out of place and swaps it in before hydration, which lost an answer a text
 * fragment had opened in the frame. When it takes over it opens the answer open in the frame,
 * whether the browser, a text fragment or the shopper opened it, before the first paint, and moves
 * keyboard focus from the frame's question to its own.
 */
export function FaqAccordion({
  items,
  ready,
  onReady,
}: {
  items: readonly FaqItem[];
  ready: boolean;
  onReady: (ready: true) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState<number[]>([0]);
  // The item whose question or answer had keyboard focus in the frame: the frame goes in the commit
  // that shows the accordion, so focus would fall to the body.
  const focused = useRef(-1);
  useLayoutEffect(() => {
    // The frame is the element before the accordion: its items are `<details>`. The last open one:
    // a browser without exclusive `<details name>` groups (Safari before 17.2) leaves the first
    // open beside the one it revealed.
    const frame = root.current?.previousElementSibling?.querySelectorAll(":scope > details");
    if (frame?.length) {
      let open = -1;
      frame.forEach((item, index) => {
        if ((item as HTMLDetailsElement).open) open = index;
        if (item.contains(document.activeElement)) focused.current = index;
      });
      // oxlint-disable-next-line react/set-state-in-effect -- the state the browser gave the frame's DOM before hydration; read in render, the client's first render would differ from the server's
      if (open !== 0) setValue(open === -1 ? [] : [open]);
    }
    onReady(true);
  }, [onReady]);
  useLayoutEffect(() => {
    if (!ready || focused.current === -1) return;
    const triggers = root.current?.querySelectorAll<HTMLElement>('[data-slot="accordion-trigger"]');
    triggers?.[focused.current]?.focus();
    focused.current = -1;
  }, [ready]);
  return (
    <Accordion
      ref={root}
      value={value}
      onValueChange={(next: number[]) => setValue(next)}
      hiddenUntilFound
      data-ready={ready ? "" : undefined}
      className="not-data-ready:hidden"
    >
      {items.map((item, index) => (
        <AccordionItem key={index} value={index}>
          <AccordionTrigger>{item.question}</AccordionTrigger>
          <AccordionContent>
            <Answer text={item.answer} />
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  );
}
