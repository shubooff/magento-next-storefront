import { SentenceFigure } from "@/components/ui/sentence-figure";

/**
 * An amount of money in running text (a currency sign before or after the digits), or a percentage
 * ("40%", the Banner's sale on the Home boards). A space may group its thousands ("1 234,00 €").
 */
const AMOUNT =
  /([$€£¥]\s?\d{1,3}(?:\s\d{3})+(?!\d)(?:[.,]\d+)?|[$€£¥]\s?\d[\d.,]*\d|[$€£¥]\s?\d|(?<!\d)\d{1,3}(?:\s\d{3})+(?:[.,]\d+)?\s?[€£%]|\d[\d.,]*\s?[€£%])/u;

/**
 * Plain text with its amounts of money and percentages in the figure face (spec 07, section 3.1: figures for prices,
 * never running text), as the boards draw "$100" in the announcement bar and the delivery note.
 */
export function FigureText({ text }: { text: string }) {
  return text
    .split(AMOUNT)
    .map((part, index) =>
      index % 2 === 1 ? <SentenceFigure key={index}>{part}</SentenceFigure> : part,
    );
}
