/** One URL of a sitemap shard: a public path without the leading slash ("" is the home page). */
export type SitemapEntry = {
  readonly path: string;
  /** W3C datetime in UTC, or null when Magento has no update time. */
  readonly lastmod: string | null;
};

export type StorefrontUrlType = "PRODUCT" | "CATEGORY" | "CMS_PAGE";

export type StorefrontUrl = {
  readonly id: number;
  readonly path: string;
  readonly lastmod: string | null;
  readonly isHome: boolean;
};

export type StorefrontUrlPage = {
  readonly items: readonly StorefrontUrl[];
  /** Pass as `afterId` for the next page; null when the page is empty. */
  readonly lastId: number | null;
  readonly hasMore: boolean;
};
