import { useId, useLayoutEffect, useState } from "react";

import { Answer } from "@/blocks/Faq/answer";
import type { FaqItem } from "@/blocks/Faq/answer";
import { ServerScript } from "@/blocks/Faq/script";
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
 * Before hydration (#432): React writes the boolean `hidden=""`, which the browser never searches,
 * and Base UI makes it `until-found` only once it has hydrated, after the browser has looked for a
 * text fragment (when the page is parsed and when it has loaded). The script after the accordion
 * makes the closed answers `until-found` while the page is parsed. An answer the browser reveals
 * before hydration (a text fragment, find-in-page, or one carried over from the frame, `frame.tsx`)
 * loses its `hidden` with no listener to open its item: `Revealed` opens it at hydration.
 */
export function FaqAccordion({ items }: { items: readonly FaqItem[] }) {
  const id = useId();
  const [value, setValue] = useState<number[]>([0]);
  return (
    <>
      <Revealed id={id} open={setValue} />
      <Accordion
        id={id}
        value={value}
        onValueChange={(next: number[]) => setValue(next)}
        hiddenUntilFound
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
      <ServerScript code={UNTIL_FOUND} />
    </>
  );
}

const UNTIL_FOUND = `document.currentScript.previousElementSibling.querySelectorAll(':scope>[data-slot="accordion-item"]>[data-closed][hidden]').forEach(function(p){p.setAttribute("hidden","until-found")})`;

/**
 * Opens, at hydration, the answer the browser revealed before it (a closed item's panel without its
 * `hidden` attribute), as Base UI's `beforematch` listener would have: one open at a time. Rendered
 * before the accordion, so its layout effect runs before the panels' own, which put
 * `hidden="until-found"` back on every closed panel. Nothing to do on a client-side navigation.
 */
function Revealed({ id, open }: { id: string; open: (value: number[]) => void }) {
  useLayoutEffect(() => {
    const panels = document.querySelectorAll(
      `[id="${CSS.escape(id)}"]>[data-slot="accordion-item"]>[data-slot="accordion-content"]`,
    );
    const revealed = Array.from(panels).findLastIndex(
      (panel) => panel.hasAttribute("data-closed") && !panel.hasAttribute("hidden"),
    );
    if (revealed !== -1) open([revealed]);
  }, [id, open]);
  return null;
}
