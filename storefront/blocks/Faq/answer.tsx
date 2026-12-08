export type FaqItem = { readonly question: string; readonly answer: string };

/** An answer: its text, or a paragraph for each part between blank lines when it has several. */
export function Answer({ text }: { text: string }) {
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
  if (paragraphs.length === 1) return <span className="whitespace-pre-line">{paragraphs[0]}</span>;
  return paragraphs.map((paragraph, index) => (
    <p key={index} className="whitespace-pre-line">
      {paragraph}
    </p>
  ));
}
