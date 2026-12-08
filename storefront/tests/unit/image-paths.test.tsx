import { getImgProps } from "next/dist/shared/lib/get-img-props";
import { prepareImageConfig } from "next/dist/shared/lib/image-config";
import * as defaultLoaderModule from "next/dist/shared/lib/image-loader";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { IMAGE_SIZES } from "@/lib/image/sizes";
import type { ImageInput } from "@/lib/image/props";
import { imageLoader, imageProps } from "@/lib/image/props";
import nextConfig from "@/next.config";

// D-110: the shop's Image renders the props lib/image/props.ts builds, a mirror of next/image's
// getImageProps without its code; they must be getImageProps' props. getImageProps is, in Next.js
// 16.4.6 (next/dist/shared/lib/image-external-get-image-props.js), getImgProps with the bundler's
// image config and the default loader, undefined props removed. The bundler's config cannot reach it
// in a unit test (it is defined at build time and read through Node's require), so this runs that
// same body with next.config's own image settings and the resizer's loader. A next/image upgrade
// that changes the props it builds fails here; the builds' HTML compares the real thing.

const config = nextConfig("phase-test").images!;
// next.config's images, as the bundler passes them (define-env.js); all set there.
const imgConf = prepareImageConfig(config as unknown as Parameters<typeof prepareImageConfig>[0]);
const defaultLoader = Reflect.get(defaultLoaderModule, "default");

/** getImageProps with the resizer's loader, a preload's high priority, as Image asks for them. */
function serverProps(input: ImageInput) {
  const { preload = false, fetchPriority, ...rest } = input;
  const { props } = getImgProps(
    // The shop's inputs are next/image's props; its own type is wider than the helper's.
    {
      ...rest,
      loader: imageLoader,
      preload,
      fetchPriority: preload ? "high" : fetchPriority,
    } as Parameters<typeof getImgProps>[0],
    { defaultLoader, imgConf },
  );
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined) delete (props as Record<string, unknown>)[key];
  }
  return props;
}

/** The mirror, as Image calls it. */
function clientProps(input: ImageInput) {
  const { preload = false, fetchPriority, ...rest } = input;
  return imageProps({ ...rest, preload, fetchPriority: preload ? "high" : fetchPriority });
}

const MEDIA = "http://api.shop.test:8180/media";
const PRODUCT = `${MEDIA}/catalog/product/cache/0c40cc075c35680261029fa6d255feee/p/-/p-w-drs-01-sand-front-1a2b3c4d.png`;
const CMS = `${MEDIA}/wysiwyg/storefront/demo/cms-home-1-ae279571.jpg`;
const SWATCH = `${MEDIA}/attribute/swatch/swatch_image/30x20/t/e/terracotta.png`;

// The shop's images, as their components pass them.
const CASES: Record<string, ImageInput> = {
  "card, lazy": {
    src: PRODUCT,
    alt: "",
    fill: true,
    sizes: IMAGE_SIZES.tile,
    className: "object-cover",
  },
  "card, first row": {
    src: PRODUCT,
    alt: "",
    fill: true,
    sizes: IMAGE_SIZES.tile,
    loading: "eager",
  },
  "card, the page's LCP": {
    src: PRODUCT,
    alt: "",
    fill: true,
    sizes: IMAGE_SIZES.tile,
    preload: true,
  },
  "card in a rail": { src: PRODUCT, alt: "Front", fill: true, sizes: IMAGE_SIZES.rail },
  "card swatch": { src: SWATCH, alt: "", width: 12, height: 12, className: "size-3" },
  "gallery main, preloaded": {
    src: PRODUCT,
    alt: "Front",
    fill: true,
    sizes: IMAGE_SIZES.gallery,
    preload: true,
    fetchPriority: "high",
  },
  "gallery main, a chosen variant": {
    src: PRODUCT,
    alt: "Front",
    fill: true,
    sizes: IMAGE_SIZES.gallery,
    loading: "eager",
  },
  "gallery thumb": { src: PRODUCT, alt: "", fill: true, sizes: IMAGE_SIZES.thumb },
  "full screen": {
    src: PRODUCT,
    alt: "Front",
    fill: true,
    sizes: IMAGE_SIZES.fullScreen,
    loading: "eager",
    draggable: false,
  },
  "full screen thumb": { src: PRODUCT, alt: "", fill: true, sizes: "48px" },
  "option swatch": { src: SWATCH, alt: "", width: 26, height: 26 },
  "facet swatch": {
    src: SWATCH,
    alt: "",
    width: 14,
    height: 14,
    "data-slot": "facet-swatch",
  } as ImageInput,
  "grouped child": { src: PRODUCT, alt: "Child", width: 56, height: 56, className: "size-full" },
  "palette thumbnail": { src: PRODUCT, alt: "", width: 32, height: 40, sizes: "32px" },
  "hero, preloaded": { src: CMS, alt: "", fill: true, sizes: IMAGE_SIZES.heroSplit, preload: true },
  "category tile": { src: CMS, alt: "", fill: true, sizes: IMAGE_SIZES.categoryTile },
  "video poster": { src: CMS, alt: "Poster", fill: true, sizes: IMAGE_SIZES.content },
  "media text": { src: CMS, alt: "", fill: true, sizes: IMAGE_SIZES.mediaText },
  "a file the resizer refuses": {
    src: `${MEDIA}/wysiwyg/logo.svg`,
    alt: "",
    fill: true,
    sizes: "100vw",
  },
  "a placeholder from Magento's static files": {
    src: "http://api.shop.test:8180/static/version1/frontend/Magento/luma/en_US/Magento_Catalog/images/product/placeholder/small_image.jpg",
    alt: "",
    fill: true,
    sizes: IMAGE_SIZES.rail,
  },
  "a fill without sizes": { src: PRODUCT, alt: "", fill: true },
  "a data URL": { src: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", alt: "", width: 1, height: 1 },
};

describe("the shop's image props and getImageProps", () => {
  it("reads next.config's ladder", () => {
    expect([...config.deviceSizes!, ...config.imageSizes!].sort((a, b) => a - b)).toEqual([
      160, 320, 640, 960, 1280, 1920,
    ]);
    expect(config.loader).toBe("custom");
  });

  for (const [name, input] of Object.entries(CASES)) {
    it(`are the same <img> for ${name}`, () => {
      const server = serverProps(input);
      const client = clientProps(input);
      expect(client).toEqual(server);
      expect(Object.keys(client)).toEqual(Object.keys(server));
      // The same keys in the same order: React writes the attributes in that order.
      // oxlint-disable-next-line nextjs/no-img-element, jsx-a11y/alt-text -- the two paths' props (alt included), rendered to compare
      const html = (props: object) => renderToStaticMarkup(<img {...props} />);
      expect(html(client)).toBe(html(server));
    });
  }
});
