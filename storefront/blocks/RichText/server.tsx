import type { RichTextProps } from "@/blocks/RichText/schema";
import { RichTextView } from "@/blocks/RichText/view";
import type { ServerBlockProps } from "@/blocks/shared/server-props";
import { magentoHtmlOptions } from "@/lib/html/options";
import { sanitizeMagentoHtml } from "@/lib/html/sanitize";
import { SanitizedHtml } from "@/lib/html/sanitized-html";
import { backgroundOf } from "@/blocks/shared/options";

/** Rich text on the live site: the stored HTML through the sanitiser, like Magento's (spec 04, section 9). */
export function RichTextServer({ body, background, placement }: ServerBlockProps<RichTextProps>) {
  const html = sanitizeMagentoHtml(body, magentoHtmlOptions());
  if (!html) return null;
  return (
    <RichTextView placement={placement} background={backgroundOf({ background })}>
      <SanitizedHtml html={html} />
    </RichTextView>
  );
}
