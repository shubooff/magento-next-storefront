import { env } from "@/lib/config/env";
import { MAGENTO_HTML_IMAGES } from "@/lib/html/images";
import { measureImage } from "@/lib/html/measure";
import type { MagentoHtmlOptions } from "@/lib/html/sanitize";

/**
 * The sanitiser's settings for this deployment: images kept under Magento's media origin, links to
 * the storefront made site-relative (Magento's link base URL is the storefront's origin, D-020),
 * images rewritten through the resizer, and an image without a size measured from its file (spec
 * 04, section 9; #335).
 */
export function magentoHtmlOptions(): MagentoHtmlOptions {
  return {
    mediaOrigin: env.magentoMediaOrigin,
    siteOrigins: [env.storefrontOrigin],
    images: MAGENTO_HTML_IMAGES,
    measure: env.measureHtmlImages ? (url, signal) => measureImage(url, { signal }) : undefined,
  };
}
