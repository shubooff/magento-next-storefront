import { MAGENTO_HTML_IMAGES } from "@/lib/html/images";
import { sanitizeMagentoHtml, type MagentoHtmlOptions } from "@/lib/html/sanitize";
import { SanitizedHtml } from "@/lib/html/sanitized-html";
import local from "@/tests/fixtures/html/magento-local.json";

// HTML from local Magento and hostile samples, sanitised in the server build and rendered
// (tests/e2e/html.spec.ts), with the real image pipeline (P2-11's URL builder and ladder).

const options: MagentoHtmlOptions = {
  mediaOrigin: local.mediaOrigin,
  siteOrigins: [local.siteOrigin],
  images: MAGENTO_HTML_IMAGES,
};

const HOSTILE = [
  "<script>window.__xss = 'script'</script>",
  "<img src=x onerror=\"window.__xss = 'img'\">",
  "<svg onload=\"window.__xss = 'svg'\"></svg>",
  "<details open ontoggle=\"window.__xss = 'details'\"><summary>s</summary></details>",
  "<iframe srcdoc=\"<script>parent.__xss = 'iframe'</script>\"></iframe>",
  '<a id="js-link" href="javascript:window.__xss = \'link\'">link</a>',
  "<noscript><p title=\"</noscript><img src=x onerror=window.__xss='noscript'>\"></noscript>",
  "<math><mtext><table><mglyph><style><img src=x onerror=window.__xss='math'></style></mglyph></table></mtext></math>",
  "<p style=\"background:url(javascript:window.__xss='style')\" onmouseover=\"window.__xss = 'hover'\">hover me</p>",
].join("\n");

export default function HtmlFixture() {
  return (
    <main>
      <h1>HTML from Magento</h1>
      <section data-testid="home">
        <SanitizedHtml html={sanitizeMagentoHtml(local.storedHome, options)} />
      </section>
      <section data-testid="lookbook">
        <SanitizedHtml html={sanitizeMagentoHtml(local.cmsPages.lookbook, options)} />
      </section>
      <section data-testid="hostile">
        <SanitizedHtml html={sanitizeMagentoHtml(HOSTILE, options)} />
      </section>
    </main>
  );
}
