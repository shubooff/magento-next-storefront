import type { ImageLoader } from "next/image";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { responsiveImage, type HtmlImages } from "@/lib/html/images";
import { sanitizeMagentoHtml, type MagentoHtmlOptions, type SafeHtml } from "@/lib/html/sanitize";
import { SanitizedHtml, SIZED_IMAGES } from "@/lib/html/sanitized-html";

import local from "../fixtures/html/magento-local.json";

// The loader as spec 03 section 7 defines it (P2-11 builds the real one): a path under /media/
// becomes /img/<width>/<rest> on the same host, anything else is returned unchanged.
const specLoader: ImageLoader = ({ src, width }) => {
  const url = new URL(src);
  if (!url.pathname.startsWith("/media/")) return src;
  return `${url.origin}/img/${width}/${url.pathname.slice("/media/".length)}`;
};

const LADDER = [160, 320, 640, 960, 1280, 1920];
const images: HtmlImages = { loader: specLoader, widths: LADDER, quality: 75, sizes: "100vw" };
const options: MagentoHtmlOptions = {
  mediaOrigin: local.mediaOrigin,
  siteOrigins: [local.siteOrigin],
  images,
};
const clean = (html: string) => sanitizeMagentoHtml(html, options);

const MEDIA = `${local.mediaOrigin}/media/`;
const IMG = `${local.mediaOrigin}/img/`;

describe("real HTML from local Magento", () => {
  const all = {
    ...Object.fromEntries(Object.entries(local.cmsPages).map(([k, v]) => [`page ${k}`, v])),
    ...Object.fromEntries(Object.entries(local.cmsBlocks).map(([k, v]) => [`block ${k}`, v])),
    "product description": local.productDescription,
    "product short description": local.productShortDescription,
    "category description": local.categoryDescription,
    "stored home": local.storedHome,
  };

  it.each(Object.entries(all))("%s keeps its text and loses classes and media URLs", (_, html) => {
    const out = clean(html);
    expect(out).not.toContain(MEDIA);
    expect(out).not.toContain("class=");
    expect(out).not.toContain("{{");
    const text = (s: string) =>
      s
        .replace(/<[^>]*>/g, "")
        .replace(/\s+/g, " ")
        .trim();
    expect(text(out)).toBe(text(html.replace(/\{\{.*?\}\}/g, "")));
  });

  it("rewrites every CMS image through the loader with the width ladder", () => {
    const out = clean(local.cmsPages.home);
    const imgs = out.match(/<img [^>]*>/g) ?? [];
    expect(imgs).toHaveLength(3);
    expect(imgs[0]).toBe(
      `<img src="${IMG}1920/wysiwyg/sample-catalog/cms-home-1-80afd080.png" alt="" ` +
        `loading="lazy" decoding="async" srcset="` +
        LADDER.map((w) => `${IMG}${w}/wysiwyg/sample-catalog/cms-home-1-80afd080.png ${w}w`).join(
          ", ",
        ) +
        `" sizes="100vw" />`,
    );
  });

  it("makes links to the storefront site-relative", () => {
    const out = clean(local.cmsPages.home);
    expect(out).toContain('<a href="/new-in">');
    expect(out).toContain('<a href="/women"><img ');
    expect(clean(local.cmsBlocks["footer-links"])).toBe(
      "<ul>\n" +
        '  <li><a href="/about-us">About us</a></li>\n' +
        '  <li><a href="/customer-service">Customer service</a></li>\n' +
        '  <li><a href="/privacy-policy">Privacy policy</a></li>\n' +
        '  <li><a href="/lookbook">Lookbook</a></li>\n' +
        "</ul>\n",
    );
  });

  it("resolves the stored {{media}} and {{store}} directives to the same result as Magento", () => {
    expect(clean(local.storedHome).trim()).toBe(clean(local.cmsPages.home).trim());
  });

  it("keeps figures and plain product HTML as they are", () => {
    expect(clean(local.cmsPages.lookbook)).toContain("<figure><img src=");
    expect(clean(local.cmsPages.lookbook)).toContain(
      "<figcaption>Wool wrap coat and fisherman jumper.</figcaption></figure>",
    );
    expect(clean(local.productDescription)).toBe(local.productDescription);
    expect(clean(local.productShortDescription)).toBe(local.productShortDescription);
  });
});

describe("hostile HTML", () => {
  const media = `${MEDIA}wysiwyg/a.png`;
  const samples: [string, string, string][] = [
    ["script", "<script>alert(1)</script><p>x</p>", "<p>x</p>"],
    ["upper-case script", "<SCRIPT SRC=//evil.test/x.js></SCRIPT><p>x</p>", "<p>x</p>"],
    ["split script", "<scr<script>x</script>ipt>alert(1)</script>", "xipt&gt;alert(1)"],
    ["event handler on text", '<p onclick="alert(1)" onmouseover=alert(1)>x</p>', "<p>x</p>"],
    ["image error handler", "<img src=x onerror=alert(1)>", ""],
    [
      "media image with handlers",
      `<img src="${media}" onerror="alert(1)" onload="alert(1)" alt="a">`,
      `<img src="${IMG}1920/wysiwyg/a.png" alt="a" loading="lazy" decoding="async" srcset="`,
    ],
    ["javascript link", '<a href="javascript:alert(1)">x</a>', "<a>x</a>"],
    ["mixed-case javascript link", '<a href="JaVaScRiPt:alert(1)">x</a>', "<a>x</a>"],
    ["tab in javascript link", '<a href="java&#x09;script:alert(1)">x</a>', "<a>x</a>"],
    ["leading space javascript link", '<a href=" javascript:alert(1)">x</a>', "<a>x</a>"],
    ["data link", '<a href="data:text/html,<script>alert(1)</script>">x</a>', "<a>x</a>"],
    ["protocol-relative link", '<a href="//evil.test/x">x</a>', "<a>x</a>"],
    ["vbscript link", '<a href="vbscript:msgbox(1)">x</a>', "<a>x</a>"],
    ["svg", "<svg onload=alert(1)><script>alert(1)</script><a>x</a></svg><p>y</p>", "<p>y</p>"],
    ["iframe", '<iframe src="https://evil.test"></iframe><p>y</p>', "<p>y</p>"],
    ["style element", "<style>body{display:none}</style><p>y</p>", "<p>y</p>"],
    ["style attribute", '<div style="background:url(javascript:alert(1))">y</div>', "<div>y</div>"],
    ["object and embed", '<object data="x.swf"></object><embed src="x.swf"><p>y</p>', "<p>y</p>"],
    ["form", '<form action="javascript:alert(1)"><input autofocus onfocus=alert(1)>y</form>', "y"],
    [
      "base, meta, link",
      '<base href="//evil.test/"><meta http-equiv="refresh" content="0;url=//evil.test"><link rel=stylesheet href=//evil.test>y',
      "y",
    ],
    ["comment", "<!--<img src=x onerror=alert(1)>-->y", "y"],
    ["noscript break-out", '<noscript><p title="</noscript><img src=x onerror=alert(1)>">', ""],
    [
      "math mutation",
      "<math><mtext><table><mglyph><style><img src=x onerror=alert(1)></style></mglyph></table></mtext></math>",
      "",
    ],
    ["image on another host", '<img src="https://evil.test/media/a.png">', ""],
    ["image outside media", `<img src="${local.mediaOrigin}/media/../app/etc/env.php">`, ""],
    ["encoded traversal", `<img src="${local.mediaOrigin}/media/%2e%2e/app/etc/env.php">`, ""],
    ["encoded slash", `<img src="${local.mediaOrigin}/media/..%2f..%2fapp/etc/env.php">`, ""],
    [
      "encoded dots and slash",
      `<img src="${local.mediaOrigin}/media/%2e%2e%2fapp/etc/env.php">`,
      "",
    ],
    ["encoded backslash", `<img src="${local.mediaOrigin}/media/..%5C..%5Capp/etc/env.php">`, ""],
    [
      "double encoding",
      `<img src="${local.mediaOrigin}/media/%252e%252e%252fapp/etc/env.php">`,
      "",
    ],
    ["data image", '<img src="data:image/svg+xml,<svg onload=alert(1)>">', ""],
    ["traversing media directive", '<img src="{{media url="../../app/etc/env.php"}}">', ""],
    [
      "quote in media directive",
      `<img src="{{media url='a.png" onerror="alert(1)'}}">`,
      `<img src="${IMG}1920/a.png%22%20onerror=%22alert(1)" alt=""`,
    ],
    [
      "widget directive",
      '<p>{{widget type="Magento\\CatalogWidget\\Block\\Product\\ProductsList"}}y</p>',
      "<p>y</p>",
    ],
    ["block directive", '{{block id="footer"}}{{if x}}y{{/if}}', "y"],
    [
      "escaped text",
      "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>",
      "<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>",
    ],
  ];

  it.each(samples)("%s", (_, html, expected) => {
    const out = clean(html);
    if (expected === "") expect(out).toBe("");
    else expect(out.startsWith(expected)).toBe(true);
    expect(out).not.toMatch(
      /<(script|svg|iframe|style|object|embed|form|input|base|meta|link|math)\b/i,
    );
    expect(out).not.toMatch(/\son[a-z]+\s*=/i);
    const tags = (pattern: RegExp) => (out.match(pattern) ?? []).length;
    expect(tags(/<a[\s>]/g)).toBe(tags(/<\/a>/g));
    expect(out).not.toMatch(/<\/?x-/);
    expect(out).not.toMatch(/(javascript|vbscript|data):/i);
  });

  it("keeps braces that are not a Magento directive, and never removes across markup", () => {
    expect(clean("<p>Size {{ name }} and {{foo}}</p>")).toBe("<p>Size {{ name }} and {{foo}}</p>");
    expect(clean("<p>Sizes: XS {{</p><h2>Care</h2><p>wash}} cold</p>")).toBe(
      '<p>Sizes: XS {{</p><h2 id="care">Care</h2><p>wash}} cold</p>',
    );
    expect(clean('<p>{{var order.increment_id}}{{config path="x"}}x</p>')).toBe("<p>x</p>");
  });

  it("links a bare {{store}} to the home page and keeps the text of {{trans}}", () => {
    expect(clean('<a href="{{store}}">home</a>')).toBe('<a href="/">home</a>');
    expect(clean("<p>{{trans \"Free shipping & returns\"}} {{trans 'Hi <b>' name=$x}}</p>")).toBe(
      "<p>Free shipping &amp; returns {{trans 'Hi <b>' name=$x}}</b></p>",
    );
    expect(clean("<p>{{trans &quot;Free shipping&quot;}}</p>")).toBe("<p>Free shipping</p>");
  });

  it("closes the tags around a dropped image", () => {
    expect(clean('<img src=x onerror=alert(1)>\n<a href="/y">y</a><p>z</p>')).toBe(
      '\n<a href="/y">y</a><p>z</p>',
    );
    expect(clean('<p><img src="x">a</p><ul><li><a>b</a></li></ul>')).toBe(
      "<p>a</p><ul><li><a>b</a></li></ul>",
    );
  });

  it("opens _blank links without an opener and drops other targets", () => {
    expect(clean('<a href="https://example.com" target="_blank" rel="opener">x</a>')).toBe(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">x</a>',
    );
    expect(clean('<a href="https://example.com" target="_top" rel="opener">x</a>')).toBe(
      '<a href="https://example.com">x</a>',
    );
  });

  it("keeps the query and fragment of a site link", () => {
    expect(clean(`<a href="${local.siteOrigin}/x?y=1#z">x</a>`)).toBe('<a href="/x?y=1#z">x</a>');
  });

  it("answers empty input with an empty string", () => {
    expect(clean("")).toBe("");
    expect(sanitizeMagentoHtml(null, options)).toBe("");
    expect(sanitizeMagentoHtml(undefined, options)).toBe("");
  });
});

describe("images", () => {
  it("never asks for more than twice the intrinsic width", () => {
    expect(responsiveImage(`${MEDIA}a.png`, 300, images)).toEqual({
      src: `${IMG}320/a.png`,
      srcset: [160, 320, 640].map((w) => `${IMG}${w}/a.png ${w}w`).join(", "),
      sizes: "(max-width: 300px) 100vw, 300px",
    });
    expect(clean(`<img src="${MEDIA}a.png" width="300" height="200" alt="">`)).toContain(
      ' width="300" height="200" />',
    );
  });

  it("drops a width that is not a number of pixels", () => {
    expect(clean(`<img src="${MEDIA}a.png" width="50%" height="x">`)).not.toMatch(/width=|height=/);
  });

  it("leaves srcset out when the loader returns originals", () => {
    const originals: HtmlImages = { ...images, loader: ({ src }) => src };
    expect(responsiveImage(`${MEDIA}a.png`, undefined, originals)).toEqual({
      src: `${MEDIA}a.png`,
    });
    expect(
      sanitizeMagentoHtml(`<img src="${MEDIA}a.png">`, { ...options, images: originals }),
    ).toBe(`<img src="${MEDIA}a.png" alt="" loading="lazy" decoding="async" />`);
  });

  it("passes the quality to the loader", () => {
    const qualities = new Set<number | undefined>();
    const loader: ImageLoader = (props) => {
      qualities.add(props.quality);
      return specLoader(props);
    };
    responsiveImage(`${MEDIA}a.png`, undefined, { ...images, loader });
    expect([...qualities]).toEqual([75]);
  });
});

describe("SanitizedHtml", () => {
  it("renders sanitised HTML in a div", () => {
    expect(renderToStaticMarkup(<SanitizedHtml html={clean("<p>x</p>")} className="prose" />)).toBe(
      `<div class="${SIZED_IMAGES.replaceAll("&", "&amp;")} prose"><p>x</p></div>`,
    );
  });

  it("renders nothing for empty HTML", () => {
    expect(renderToStaticMarkup(<SanitizedHtml html={"" as SafeHtml} />)).toBe("");
  });

  it("is a paragraph for inline markup only, and a div for any tag a paragraph cannot hold", () => {
    const tag = (html: SafeHtml) =>
      renderToStaticMarkup(<SanitizedHtml html={html} paragraph />).slice(1, 4);
    expect(tag(clean("Linen <strong>wrap</strong> dress<br>in linen."))).toBe("p c");
    // Every tag the sanitiser keeps that is not phrasing content: in a <p> the browser's parser
    // would close the paragraph before it, and the DOM would not match the server's markup.
    for (const name of [
      "p",
      "div",
      "section",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "blockquote",
      "pre",
      "ul",
      "ol",
      "li",
      "dl",
      "dt",
      "dd",
      "figure",
      "figcaption",
      "table",
      "caption",
      "thead",
      "tbody",
      "tfoot",
      "tr",
      "th",
      "td",
    ]) {
      const html = clean(`Text <${name}>x</${name}>`);
      expect(html, name).toContain(`<${name}`);
      expect(tag(html), name).toBe("div");
    }
    expect(tag(clean("Text <hr>more"))).toBe("div");
  });
});

describe("heading anchors (D-108)", () => {
  it("gives each h2 and h3 its text's anchor, so a #… link lands on it", () => {
    expect(clean("<h2>Delivery</h2><p>x</p><h3>Size guide: women&#39;s clothing</h3>")).toBe(
      '<h2 id="delivery">Delivery</h2><p>x</p><h3 id="size-guide-womens-clothing">Size guide: women\'s clothing</h3>',
    );
    expect(clean("<h2><strong>Café</strong> &amp; more</h2>")).toBe(
      '<h2 id="cafe-more"><strong>Café</strong> &amp; more</h2>',
    );
    // A heading of no letter or digit has none; h1 and h4 are left alone.
    expect(clean("<h2>!!!</h2><h4>Notes</h4>")).toBe("<h2>!!!</h2><h4>Notes</h4>");
  });

  it("keeps an id only of the anchor's shape, and on headings only", () => {
    expect(clean('<h2 id="returns-policy">Returns</h2>')).toBe(
      '<h2 id="returns-policy">Returns</h2>',
    );
    for (const id of ['x" onclick="alert(1)', "Upper", "a b", "javascript:x", "__proto__"]) {
      const out = clean(`<h2 id='${id}'>Returns</h2>`);
      expect(out, id).toBe('<h2 id="returns">Returns</h2>');
    }
    expect(clean('<p id="delivery">x</p><a id="y" href="/x">y</a>')).toBe(
      '<p>x</p><a href="/x">y</a>',
    );
  });

  it("numbers a repeated heading text, so no id appears twice (#311's review)", () => {
    expect(
      clean('<h2>Returns</h2><h3>Returns</h3><h2 id="returns-2">Other</h2><h2>Returns</h2>'),
    ).toBe(
      '<h2 id="returns">Returns</h2><h3 id="returns-3">Returns</h3><h2 id="returns-2">Other</h2><h2 id="returns-4">Returns</h2>',
    );
  });
});
