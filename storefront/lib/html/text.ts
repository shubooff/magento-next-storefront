import "server-only";

import sanitizeHtml from "sanitize-html";

// Plain text from Magento's HTML, for meta descriptions and structured data (spec 03, section 6).

/** Elements that separate words: their tags become a space, so `<p>a</p><p>b</p>` reads "a b". */
const BLOCK_TAG =
  /<\/?(?:address|article|aside|blockquote|br|dd|div|dl|dt|figcaption|figure|footer|h[1-6]|header|hr|li|ol|p|pre|section|table|td|th|tr|ul)\b/gi;

/**
 * The text of an HTML fragment: tags, scripts and styles dropped, entities decoded, whitespace
 * collapsed. The result is text, not HTML: render it as text (React escapes it), never as markup.
 */
export function htmlToText(html: string | null | undefined): string {
  if (!html) return "";
  const text = sanitizeHtml(html.replace(BLOCK_TAG, " $&"), {
    allowedTags: [],
    allowedAttributes: {},
  });
  // sanitize-html decodes every entity and escapes only these three in its output.
  return text
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * At most `max` characters of `text`, cut at a word boundary with an ellipsis when it is longer:
 * a search result snippet shows about 160.
 */
export function summarise(text: string, max = 160): string {
  // By code points, so a cut never splits a character outside the Basic Multilingual Plane.
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  const cut = chars.slice(0, max - 1).join("");
  const space = cut.lastIndexOf(" ");
  return `${(space > cut.length / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, "")}…`;
}

/**
 * A page's description: Magento's meta description, else the text of the first HTML fragment that
 * has any; as text and summarised either way (Magento's default meta description mask copies the
 * whole description, HTML included), empty when there is none.
 */
export function pageSummary(
  metaDescription: string | null | undefined,
  ...html: ReadonlyArray<string | null | undefined>
): string {
  for (const fragment of [metaDescription, ...html]) {
    const text = htmlToText(fragment);
    if (text) return summarise(text);
  }
  return "";
}
