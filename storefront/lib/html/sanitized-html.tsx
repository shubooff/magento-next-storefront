import type { SafeHtml } from "@/lib/html/sanitize";
import { cn } from "@/lib/utils";

/**
 * A tag that cannot sit inside a paragraph: every one the sanitiser allows (`ALLOWED_TAGS` in
 * `lib/html/sanitize.ts`) that is not phrasing content. In a `<p>` the browser's parser would close
 * the paragraph before it, so the server's markup and the DOM would differ (a hydration mismatch).
 */
const BLOCK_TAG =
  /<(?:p|div|section|h[1-6]|hr|blockquote|pre|ul|ol|li|dl|dt|dd|figure|figcaption|table|caption|thead|tbody|tfoot|tr|th|td)\b/i;

/**
 * Images fit the column at their own ratio. One whose size the sanitiser measured (`data-fill`, D-117)
 * is shown at the width of `IMAGE_SIZES.content`'s slot, "(min-width: 1024px) 66vw, 100vw" (lg is
 * 1024 px), so its `sizes` stays true; `tests/unit/html-image-size.test.ts` holds the two equal.
 */
export const SIZED_IMAGES =
  "[&_img]:h-auto [&_img]:max-w-full [&_img[data-fill]]:w-screen lg:[&_img[data-fill]]:w-[66vw]";

/**
 * Renders HTML from `sanitizeMagentoHtml`; nothing else may reach `dangerouslySetInnerHTML`.
 * `paragraph`: text with only inline markup (a short description written as one line) is a
 * paragraph, as the boards draw it; HTML with blocks of its own keeps its wrapper.
 */
export function SanitizedHtml({
  html,
  className,
  paragraph = false,
}: {
  html: SafeHtml;
  className?: string;
  paragraph?: boolean;
}) {
  if (!html) return null;
  const Element = paragraph && !BLOCK_TAG.test(html) ? "p" : "div";
  return (
    <Element className={cn(SIZED_IMAGES, className)} dangerouslySetInnerHTML={{ __html: html }} />
  );
}
