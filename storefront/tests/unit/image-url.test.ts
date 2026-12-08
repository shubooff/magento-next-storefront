import { describe, expect, it } from "vitest";

import { MAGENTO_HTML_IMAGES, responsiveImage } from "@/lib/html/images";
import imageLoader from "@/lib/image/loader";
import { IMAGE_WIDTHS, imageUrl, ladderWidth } from "@/lib/image/url";
import config from "@/next.config";

const MEDIA = "http://api.shop.test:8180/media";
const ORIGINAL = `${MEDIA}/catalog/product/p/-/p-w-drs-01-sand-front-1a2b3c4d.png`;
const CACHED = `${MEDIA}/catalog/product/cache/0c40cc075c35680261029fa6d255feee/p/-/p-w-drs-01-sand-front-1a2b3c4d.png`;
const RESIZED_640 =
  "http://api.shop.test:8180/img/640/catalog/product/p/-/p-w-drs-01-sand-front-1a2b3c4d.png";

describe("ladderWidth", () => {
  it("keeps a ladder width", () => {
    for (const width of IMAGE_WIDTHS) expect(ladderWidth(width)).toBe(width);
  });

  it("rounds any other width up to the next step", () => {
    expect(ladderWidth(1)).toBe(160);
    expect(ladderWidth(161)).toBe(320);
    expect(ladderWidth(750)).toBe(960);
    expect(ladderWidth(1281)).toBe(1920);
  });

  it("caps at the largest step", () => {
    expect(ladderWidth(3840)).toBe(1920);
  });
});

describe("imageUrl", () => {
  it("maps a Magento media URL to the resizer on the same host", () => {
    expect(imageUrl(ORIGINAL, 640)).toBe(RESIZED_640);
    expect(imageUrl("https://api.example.com/media/wysiwyg/home/hero.jpg", 1920)).toBe(
      "https://api.example.com/img/1920/wysiwyg/home/hero.jpg",
    );
  });

  it("rounds the width up to the ladder", () => {
    expect(imageUrl(ORIGINAL, 600)).toBe(RESIZED_640);
  });

  it("accepts an upper-case extension, as edge does", () => {
    expect(imageUrl(`${MEDIA}/wysiwyg/home/hero.JPG`, 640)).toBe(
      "http://api.shop.test:8180/img/640/wysiwyg/home/hero.JPG",
    );
  });

  it("resizes the original of an image from Magento's product image cache", () => {
    expect(imageUrl(CACHED, 640)).toBe(RESIZED_640);
  });

  it("drops the query string and fragment", () => {
    expect(imageUrl(`${ORIGINAL}?width=265&height=331&store=default#x`, 640)).toBe(RESIZED_640);
  });

  it("returns every other src unchanged", () => {
    for (const src of [
      "/logo.svg",
      "/media/catalog/product/p/-/x.png",
      "http://api.shop.test:8180/static/frontend/Magento/luma/en_US/Magento_Catalog/images/product/placeholder/image.jpg",
      "https://cdn.example.com/images/media/x.jpg",
      "data:image/png;base64,AAAA",
      "http://api.shop.test:8180/media/logo/stores/1/logo.png",
      "http://api.shop.test:8180/media/favicon/stores/1/favicon.png",
      "http://api.shop.test:8180/media/customer/a/b/photo.png",
      "http://api.shop.test:8180/media/wysiwyg/home/banner.svg",
      "http://api.shop.test:8180/media/wysiwyg/home/banner.avif",
      "http://api.shop.test:8180/media/wysiwyg/home/summer%20sale.jpg",
      "http://api.shop.test:8180/media/wysiwyg/home/summer sale.jpg",
      "http://api.shop.test:8180/media/wysiwyg/home/a+b.jpg",
      "http://",
    ]) {
      expect(imageUrl(src, 640)).toBe(src);
    }
  });
});

describe("the images configuration", () => {
  const images = config("phase-test").images ?? {};

  it("uses the custom loader file", () => {
    expect(images.loader).toBe("custom");
    expect(images.loaderFile).toBe("./lib/image/loader.ts");
  });

  it("asks only for ladder widths", () => {
    expect([...(images.imageSizes ?? []), ...(images.deviceSizes ?? [])]).toEqual([
      ...IMAGE_WIDTHS,
    ]);
    expect(images.qualities).toEqual([75]);
  });

  it("loads every width next/image may ask for from a ladder step of the resizer", () => {
    for (let width = 1; width <= 4000; width += 1) {
      expect(imageLoader({ src: CACHED, width, quality: 75 })).toMatch(
        /^http:\/\/api\.shop\.test:8180\/img\/(160|320|640|960|1280|1920)\/catalog\/product\/p\/-\//,
      );
    }
  });
});

describe("the HTML sanitiser's image pipeline", () => {
  it("gives a media image a srcset of resizer URLs over the ladder and the content sizes", () => {
    const image = responsiveImage(`${MEDIA}/wysiwyg/home/hero.jpg`, undefined, MAGENTO_HTML_IMAGES);
    expect(image.src).toBe("http://api.shop.test:8180/img/1920/wysiwyg/home/hero.jpg");
    expect(image.srcset?.split(", ")).toEqual(
      IMAGE_WIDTHS.map((w) => `http://api.shop.test:8180/img/${w}/wysiwyg/home/hero.jpg ${w}w`),
    );
    expect(image.sizes).toBe("(min-width: 1024px) 66vw, 100vw");
  });

  it("serves an image the resizer refuses as the original, without a srcset", () => {
    const src = `${MEDIA}/wysiwyg/home/banner.svg`;
    expect(responsiveImage(src, undefined, MAGENTO_HTML_IMAGES)).toEqual({ src });
  });
});
