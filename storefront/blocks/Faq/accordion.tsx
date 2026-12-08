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
 */
export function FaqAccordion({ items }: { items: readonly FaqItem[] }) {
  return (
    <Accordion defaultValue={[0]} hiddenUntilFound>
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
