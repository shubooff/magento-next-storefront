import { cn } from "cn";

/**
 * An amount in the figure face inside a sentence ("40 %", "1 234,00 €"). A space in the amount is
 * set in the text's face: the figure face gives it a digit's width, about three times the
 * sentence's own spaces (#781).
 */
export function SentenceFigure({ children, className }: { children: string; className?: string }) {
  return (
    <span className={cn("figure", className)}>
      {children.split(/(\s)/u).map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className="font-sans">
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </span>
  );
}
