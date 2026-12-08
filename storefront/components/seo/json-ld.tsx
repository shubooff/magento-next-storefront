import { serializeJsonLd } from "@/lib/seo/structured-data";
import type { StructuredData } from "@/lib/seo/structured-data";

/**
 * Structured data as JSON-LD scripts, one per item (spec 03, section 6); null items are left out.
 * The only `dangerouslySetInnerHTML` outside the HTML sanitiser (spec 00, rule 9): its text is
 * JSON with `<` escaped.
 */
export function JsonLd({ data }: { data: ReadonlyArray<StructuredData | null> }) {
  return data.map((item, index) =>
    item === null ? null : (
      <script
        key={index}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(item) }}
      />
    ),
  );
}
