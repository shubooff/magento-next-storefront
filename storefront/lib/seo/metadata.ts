import type { Metadata } from "next";

import type { CatalogImage } from "@/lib/catalog/types";
import { imageUrl } from "@/lib/image/url";
import type { StoreSeo } from "@/lib/store/types";

// Page metadata (spec 03, section 6). Pure, so unit tests cover it; pages pass it only what their
// cached reads returned (spec 00, rule 1).

/** What the metadata of every page needs from the store: its locale, name and defaults. */
export type SiteSeo = {
  readonly origin: string;
  readonly locale: string;
  readonly name: string | null;
  readonly seo: StoreSeo;
};

/** One page's own metadata, before the store's title prefix, suffix and defaults are applied. */
export type PageSeo = {
  /** The page's own title; null for the store's default title. */
  readonly title: string | null;
  /** Empty: the store's default description, if it has one. */
  readonly description: string;
  /** The page's canonical path, starting with "/"; null for a page without a canonical URL. */
  readonly path: string | null;
  /** The image social cards show; null for none. */
  readonly image?: CatalogImage | null;
  /** `noindex, follow` (spec 03, sections 3.3 and 5). */
  readonly noindex?: boolean;
  /**
   * The Open Graph type. `product` is not one Next.js writes: a product page writes `og:type`
   * and its price tags itself, next to its structured data.
   */
  readonly type?: "website" | "product";
};

/** The width an Open Graph image is served at: one step of the image ladder (spec 03, section 7). */
export const SOCIAL_IMAGE_WIDTH = 1280;

export const NOINDEX: NonNullable<Metadata["robots"]> = { index: false, follow: true };

/** Magento's title prefix and suffix around a page's title (`Prefix Title Suffix`). */
export function pageTitle(seo: StoreSeo, title: string): string {
  return [seo.titlePrefix, title, seo.titleSuffix].filter(Boolean).join(" ");
}

/** Open Graph writes locales with an underscore: `en_US`. */
export function openGraphLocale(locale: string): string {
  return locale.replaceAll("-", "_");
}

/** An absolute URL of `path` on the storefront's origin. */
export function absoluteUrl(origin: string, path: string): string {
  return new URL(path, origin).href;
}

/**
 * The store's defaults for every page (the root layout): the default title and description, and
 * the Open Graph site name and locale.
 */
export function siteMetadata(site: SiteSeo): Metadata {
  const title = siteTitle(site);
  return {
    ...(title !== null && { title }),
    ...(site.seo.defaultDescription && { description: site.seo.defaultDescription }),
    openGraph: openGraphBase(site),
  };
}

/** A page's metadata: title, description, canonical URL, Open Graph and Twitter tags. */
export function pageMetadata(site: SiteSeo, page: PageSeo): Metadata {
  const title = page.title === null ? siteTitle(site) : pageTitle(site.seo, page.title);
  const description = page.description || site.seo.defaultDescription || null;
  const url = page.path === null ? null : absoluteUrl(site.origin, page.path);
  const image = page.image
    ? { url: imageUrl(page.image.url, SOCIAL_IMAGE_WIDTH), alt: page.image.label }
    : null;
  return {
    ...(title !== null && { title: { absolute: title } }),
    ...(description !== null && { description }),
    ...(url !== null && !page.noindex && { alternates: { canonical: url } }),
    ...(page.noindex && { robots: NOINDEX }),
    openGraph: {
      ...openGraphBase(site),
      ...(page.type !== "product" && { type: "website" }),
      ...(title !== null && { title }),
      ...(description !== null && { description }),
      ...(url !== null && { url }),
      ...(image !== null && { images: [image] }),
    },
    twitter: {
      card: image === null ? "summary" : "summary_large_image",
      ...(title !== null && { title }),
      ...(description !== null && { description }),
      ...(image !== null && { images: [image] }),
    },
  };
}

function siteTitle(site: SiteSeo): string | null {
  const title = site.seo.defaultTitle ?? site.name;
  return title === null ? null : pageTitle(site.seo, title);
}

function openGraphBase(site: SiteSeo) {
  return {
    locale: openGraphLocale(site.locale),
    ...(site.name !== null && { siteName: site.name }),
  };
}
