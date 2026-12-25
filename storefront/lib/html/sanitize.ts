import "server-only";

import sanitizeHtml from "sanitize-html";

import { ANCHOR, headingAnchor } from "@/lib/html/anchor";
import type { ImageSize } from "@/lib/html/image-size";
import { MAGENTO_HTML_IMAGES, responsiveImage, type HtmlImages } from "@/lib/html/images";

declare const safeHtml: unique symbol;

/** HTML that went through `sanitizeMagentoHtml`; the only input `SanitizedHtml` renders. */
export type SafeHtml = string & { readonly [safeHtml]: true };

export type MagentoHtmlOptions = {
  /** `MAGENTO_MEDIA_ORIGIN`: images are kept only when they are under its `/media/`. */
  readonly mediaOrigin: string;
  /** Origins whose links become site-relative: `STOREFRONT_ORIGIN` and Magento's link base URL. */
  readonly siteOrigins: readonly string[];
  readonly images: HtmlImages;
  /**
   * The size of an image by its media URL (`https://<media host>/media/…`), for an `<img>` that has
   * no `width` or `height` of its own (#335): what `sanitizeMagentoHtmlWithSizes` measured.
   */
  readonly imageSizes?: ReadonlyMap<string, ImageSize>;
  /**
   * Reads an image's size from its file (`measureImage`); `sanitizeMagentoHtmlWithSizes` calls it for
   * each image without a size, with its deadline's signal. `null`: the file has no size to read.
   * A throw: it could not tell now (the HTML is then incomplete).
   */
  readonly measure?: (url: string, signal: AbortSignal) => Promise<ImageSize | null>;
};

/** HTML from `sanitizeMagentoHtmlWithSizes`; `complete` is false when a measurement failed. */
export type SizedHtml = { readonly html: SafeHtml; readonly complete: boolean };

/** At most this many images of one HTML are measured; the rest keep the size they have, if any. */
export const MAX_MEASURED_IMAGES = 24;
/** All the measurements of one HTML end by then; an image not measured by then counts as failed. */
export const MEASURE_DEADLINE_MS = 3000;
/** Images measured at once. */
const MEASURE_CONCURRENCY = 6;

const MEDIA_PATH = "/media/";

const ALLOWED_TAGS = [
  "p",
  "br",
  "hr",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "small",
  "mark",
  "sub",
  "sup",
  "span",
  "blockquote",
  "q",
  "cite",
  "abbr",
  "code",
  "pre",
  "ul",
  "ol",
  "li",
  "dl",
  "dt",
  "dd",
  "a",
  "img",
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
  "div",
  "section",
];

const NON_TEXT_TAGS = [
  "script",
  "style",
  "textarea",
  "option",
  "xmp",
  "noscript",
  "template",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "title",
  "select",
];

/**
 * The directives Magento's template filters know, block forms included. Other `{{…}}` text is
 * left alone, as Magento leaves it, and no match crosses markup.
 */
const DIRECTIVE =
  /\{\{(\/?)(media|store|widget|block|var|trans|config|customvar|if|else|depend|for|layout|template|view|css|inlinecss|protocol|htmlescape|skin)\b([^<>]*?)\}\}/gi;
/** Encoded separators, dots, NUL or percent signs: a resizer that decodes them could leave `/media/`. */
const ENCODED_PATH_TRICK = /%(2f|5c|2e|25|00)/i;
const TRANS_TEXT = /^\s*(?:"([^"]*)"|'([^']*)')/;
const DIRECTIVE_PARAM = /([a-z_]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/gi;

/**
 * Sanitise HTML from Magento (descriptions, CMS content) with a strict allow-list. Runs inside
 * the `fetch*` operation that reads it, so only sanitised HTML is cached (spec 01 section 2).
 * Not idempotent: images come out as loader URLs, which are not under `/media/`.
 */
export function sanitizeMagentoHtml(
  html: string | null | undefined,
  options: MagentoHtmlOptions,
): SafeHtml {
  if (!html) return "" as SafeHtml;
  return withAnchors(clean(html, options)) as SafeHtml;
}

/**
 * `sanitizeMagentoHtml`, with every kept image that has no `width` or `height` given its file's
 * size first (#335, D-117), so the browser reserves its box before it loads and nothing below it
 * moves. The `fetch*` operations call this one, so the sizes are cached with the HTML: one small
 * read per image when it is cached, never per visitor. All of one HTML's reads share one deadline.
 * An image whose file has no readable size keeps none; one whose read failed or did not finish in
 * time keeps none too, and makes the result incomplete (logged), which `settle()` keeps briefly.
 */
export async function sanitizeMagentoHtmlWithSizes(
  html: string | null | undefined,
  options: MagentoHtmlOptions,
): Promise<SizedHtml> {
  if (!html || !options.measure)
    return { html: sanitizeMagentoHtml(html, options), complete: true };
  const sizeless = new Set<string>();
  clean(html, options, (source) => sizeless.add(source));
  const sources = [...sizeless].slice(0, MAX_MEASURED_IMAGES);
  if (sources.length === 0) return { html: sanitizeMagentoHtml(html, options), complete: true };

  const imageSizes = new Map(options.imageSizes);
  const measure = options.measure;
  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), MEASURE_DEADLINE_MS);
  const failed: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < sources.length) {
      const source = sources[next++]!;
      if (deadline.signal.aborted) {
        failed.push(source);
        continue;
      }
      try {
        const size = await measure(source, deadline.signal);
        if (size) imageSizes.set(source, size);
      } catch {
        failed.push(source);
      }
    }
  };
  try {
    await Promise.all(
      Array.from({ length: Math.min(MEASURE_CONCURRENCY, sources.length) }, worker),
    );
  } finally {
    clearTimeout(timer);
  }
  if (failed.length > 0) {
    console.error("HTML image sizes: some images could not be measured; they keep no size", {
      failed: failed.length,
      of: sources.length,
      first: failed[0],
    });
  }
  return {
    html: sanitizeMagentoHtml(html, { ...options, imageSizes }),
    complete: failed.length === 0,
  };
}

/**
 * The sanitiser itself. `sizeless`: called with the media URL of each kept image that has neither
 * its own size nor a measured one.
 */
function clean(
  html: string,
  options: MagentoHtmlOptions,
  sizeless?: (source: string) => void,
): string {
  const mediaBase = new URL(MEDIA_PATH, options.mediaOrigin);
  const siteHosts = new Set(options.siteOrigins.map((origin) => new URL(origin).host));

  return sanitizeHtml(resolveDirectives(html, mediaBase), {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      // An anchor of the slug shape only (D-108); see headingAttributes.
      h2: ["id"],
      h3: ["id"],
      // `data-fill` is the sanitiser's own marker (imageAttributes builds an image's attributes anew).
      img: ["src", "srcset", "sizes", "alt", "width", "height", "loading", "decoding", "data-fill"],
      ol: ["start"],
      th: ["colspan", "rowspan", "scope"],
      td: ["colspan", "rowspan"],
      abbr: ["title"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    allowedSchemesByTag: { img: ["http", "https"] },
    allowProtocolRelative: false,
    disallowedTagsMode: "discard",
    nonTextTags: NON_TEXT_TAGS,
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: linkAttributes(attribs, siteHosts) }),
      h2: headingAttributes,
      h3: headingAttributes,
      img: (tagName, attribs) => ({
        tagName,
        attribs: imageAttributes(attribs, mediaBase, options, sizeless) ?? {},
      }),
    },
    // Renaming a void tag to drop it leaks the new name into the next closing tag at its depth.
    exclusiveFilter: (frame) => frame.tag === "img" && !frame.attribs.src,
  });
}

/** A heading keeps an `id` only of the anchor shape (`lib/html/anchor.ts`); any other is dropped. */
function headingAttributes(tagName: string, attribs: sanitizeHtml.Attributes) {
  const id = attribs.id?.trim();
  const kept: sanitizeHtml.Attributes = id && ANCHOR.test(id) ? { id } : {};
  return { tagName, attribs: kept };
}

const HEADING = /<(h[23])>([\s\S]*?)<\/\1>/g;
const ENTITY: Readonly<Record<string, string>> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

/**
 * Gives every `h2` and `h3` without an id its text's anchor (D-108), so "#delivery" lands on a
 * "Delivery" heading; a repeated text in the same HTML gets a number ("delivery-2"), so no id
 * appears twice in it. Runs on the sanitiser's output, whose headings carry no attribute but an
 * anchor, and the anchor holds only letters, digits and hyphens.
 */
function withAnchors(html: string): string {
  const used = new Set([...html.matchAll(/<h[23] id="([^"]+)">/g)].map((match) => match[1]!));
  return html.replace(HEADING, (whole, tag: string, inner: string) => {
    const text = inner
      .replace(/<[^>]*>/g, "")
      .replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITY[entity]!);
    const anchor = headingAnchor(text);
    if (!anchor) return whole;
    let id = anchor;
    for (let n = 2; used.has(id); n++) id = `${anchor}-${n}`;
    used.add(id);
    return `<${tag} id="${id}">${inner}</${tag}>`;
  });
}

/**
 * The ids the headings of `html` have once it is sanitised, read from the sanitiser's own output, so
 * they are the ones on the page. The hosts and images of the options play no part in them.
 */
export function headingIds(html: string): string[] {
  const safe = sanitizeMagentoHtml(html, {
    mediaOrigin: "https://media.invalid",
    siteOrigins: [],
    images: MAGENTO_HTML_IMAGES,
  });
  return [...safe.matchAll(/<h[23] id="([^"]+)">/g)].map((match) => match[1]!);
}

function resolveDirectives(html: string, mediaBase: URL): string {
  return html.replace(DIRECTIVE, (_match, closing: string, name: string, body: string) => {
    if (closing) return "";
    const params = directiveParams(body);
    switch (name.toLowerCase()) {
      case "media":
        return escapeAttribute(mediaUrl(params.get("url"), mediaBase) ?? "");
      case "store":
        return escapeAttribute(
          storePath(params.get("direct_url") ?? params.get("url") ?? "") ?? "",
        );
      case "trans":
        return escapeAttribute(
          TRANS_TEXT.exec(body.replaceAll("&quot;", '"'))
            ?.slice(1)
            .find((t) => t !== undefined) ?? "",
        );
      default:
        return "";
    }
  });
}

function directiveParams(body: string): Map<string, string> {
  const params = new Map<string, string>();
  for (const match of body.replaceAll("&quot;", '"').matchAll(DIRECTIVE_PARAM)) {
    params.set(match[1]!.toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  }
  return params;
}

function mediaUrl(path: string | undefined, mediaBase: URL): string | undefined {
  if (!path) return undefined;
  const url = parseUrl(path.replace(/^\/+/, ""), mediaBase);
  return url && isMedia(url, mediaBase) ? url.href : undefined;
}

function storePath(path: string | undefined): string | undefined {
  if (path === undefined) return undefined;
  const url = parseUrl(path.replace(/^\/+/, ""), new URL("https://site.invalid/"));
  return url && url.host === "site.invalid" ? `${url.pathname}${url.search}${url.hash}` : undefined;
}

function linkAttributes(
  attribs: sanitizeHtml.Attributes,
  siteHosts: ReadonlySet<string>,
): sanitizeHtml.Attributes {
  const { href, title, target } = attribs;
  const result: sanitizeHtml.Attributes = {};
  if (href !== undefined) {
    const url = parseUrl(href.trim());
    result.href =
      url && (url.protocol === "http:" || url.protocol === "https:") && siteHosts.has(url.host)
        ? `${url.pathname}${url.search}${url.hash}`
        : href;
  }
  if (title !== undefined) result.title = title;
  if (target === "_blank") {
    result.target = "_blank";
    result.rel = "noopener noreferrer";
  }
  return result;
}

function imageAttributes(
  attribs: sanitizeHtml.Attributes,
  mediaBase: URL,
  options: MagentoHtmlOptions,
  sizeless?: (source: string) => void,
): sanitizeHtml.Attributes | undefined {
  const url = attribs.src ? parseUrl(attribs.src.trim(), new URL("/", mediaBase)) : undefined;
  if (!url || !isMedia(url, mediaBase)) return undefined;

  const source = `${mediaBase.origin}${url.pathname.replaceAll(",", "%2C")}`;
  const ownWidth = pixels(attribs.width);
  const ownHeight = pixels(attribs.height);
  // The `srcset` and `sizes` follow only the HTML's own width (the width it is shown at). A measured
  // size is the file's, which says nothing about the width it is shown at, so it gives only the
  // ratio: with neither side in the HTML, `data-fill` has `SanitizedHtml` show the image at the
  // `sizes` slot's width (as before, when its loaded file set it), and the two attributes its height.
  const image = responsiveImage(source, ownWidth, options.images);
  let width = ownWidth;
  let height = ownHeight;
  let fill = false;
  if (width === undefined || height === undefined) {
    const measured = options.imageSizes?.get(source);
    if (!measured) sizeless?.(source);
    else if (width !== undefined)
      height = Math.max(1, Math.round((width * measured.height) / measured.width));
    else if (height !== undefined)
      width = Math.max(1, Math.round((height * measured.width) / measured.height));
    else {
      ({ width, height } = measured);
      fill = true;
    }
  }
  const result: sanitizeHtml.Attributes = {
    src: image.src,
    alt: attribs.alt ?? "",
    loading: "lazy",
    decoding: "async",
  };
  if (image.srcset && image.sizes) {
    result.srcset = image.srcset;
    result.sizes = image.sizes;
  }
  if (width !== undefined) result.width = String(width);
  if (height !== undefined) result.height = String(height);
  if (fill) result["data-fill"] = "";
  return result;
}

function isMedia(url: URL, mediaBase: URL): boolean {
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.host === mediaBase.host &&
    url.pathname.startsWith(mediaBase.pathname) &&
    url.pathname.length > mediaBase.pathname.length &&
    !ENCODED_PATH_TRICK.test(url.pathname)
  );
}

function pixels(value: string | undefined): number | undefined {
  if (!value || !/^\d{1,5}$/.test(value.trim())) return undefined;
  const number = Number(value.trim());
  return number > 0 ? number : undefined;
}

function parseUrl(value: string, base?: URL): URL | undefined {
  try {
    return new URL(value, base);
  } catch {
    return undefined;
  }
}

function escapeAttribute(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
