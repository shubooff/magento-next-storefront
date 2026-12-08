import { useId } from "react";

import { Answer } from "@/blocks/Faq/answer";
import type { FaqItem } from "@/blocks/Faq/answer";
import { Disclosure, DisclosureIcon, DisclosureTrigger } from "@/components/ui/disclosure";

/**
 * The Faq's questions without client code: the Disclosure primitive (native `<details>` and
 * `<summary>`) drawn to the Accordion primitive's boxes, the first open, one open at a time (a shared `name`). Rendered by the
 * server as the frame shown until the accordion's code has loaded on a client-side navigation
 * (`lazy.tsx`, #277), so nothing moves; the server's HTML has the accordion itself. The questions
 * are headings only in the accordion: in a `<summary>`, which screen readers treat as a button, a
 * heading is flattened.
 */
export function FaqFrame({ items }: { items: readonly FaqItem[] }) {
  // Names each answer's region by its question, and groups the items into one exclusive set.
  const id = useId();
  return (
    <div data-slot="accordion" className="flex w-full flex-col border-t">
      {items.map((item, index) => (
        <Disclosure
          key={index}
          data-slot="accordion-item"
          open={index === 0}
          name={id}
          className="border-b"
        >
          {/* As the Accordion primitive draws it: the trigger (here the summary) is the row, 12 px
              above and below and a 12 px gap at weight 500; its heading is the same box, at weight
              700, with no padding or gap of its own. */}
          <DisclosureTrigger
            id={`${id}-${index}`}
            data-slot="accordion-trigger"
            className="block gap-3 py-3 text-left text-sm font-medium"
          >
            <h3 className="-my-3 flex w-full items-start justify-between text-sm font-bold">
              <span className="py-3 font-medium wrap-label">{item.question}</span>
              <DisclosureIcon
                data-slot="accordion-trigger-icon"
                className="pointer-events-none mt-3.5 ml-3 duration-(--duration-fast) ease-standard"
              />
            </h3>
          </DisclosureTrigger>
          <div
            role="region"
            aria-labelledby={`${id}-${index}`}
            data-slot="accordion-content"
            className="pb-3 text-sm text-muted-foreground [&_p:not(:last-child)]:mb-4"
          >
            <Answer text={item.answer} />
          </div>
        </Disclosure>
      ))}
    </div>
  );
}
