import { env } from "@/lib/config/env";
import { NotFoundError } from "@/lib/magento/not-found";
import { sitemapResponse } from "@/lib/sitemap/respond";
import { getCategorySitemap, getCmsSitemap, getProductSitemap } from "@/lib/sitemap/server";
import type { SitemapEntry } from "@/lib/sitemap/types";
import { urlSet, XML_HEADERS } from "@/lib/sitemap/xml";
import type { StoreContext } from "@/lib/store/request";
import { storeFromHost } from "@/lib/store/request";

// The shards the index lists: /sitemap/products/<n>.xml, /sitemap/categories.xml, /sitemap/cms.xml.
function entries(store: StoreContext, shard: readonly string[]): Promise<SitemapEntry[]> {
  const [first, second, ...rest] = shard;
  if (rest.length === 0 && second === undefined) {
    if (first === "categories.xml") return getCategorySitemap(store);
    if (first === "cms.xml") return getCmsSitemap(store);
  }
  if (rest.length === 0 && first === "products" && second !== undefined) {
    const match = /^([1-9]\d{0,5})\.xml$/.exec(second);
    if (match) return getProductSitemap(store, Number(match[1]));
  }
  throw new NotFoundError(`No sitemap /sitemap/${shard.join("/")}`);
}

export function GET(
  request: Request,
  context: RouteContext<"/sitemap/[...shard]">,
): Promise<Response> {
  return sitemapResponse(async () => {
    const { shard } = await context.params;
    const store = storeFromHost(request.headers.get("host"));
    const urls = await entries(store, shard);
    return new Response(urlSet(env.storefrontOrigin, urls), { headers: XML_HEADERS });
  });
}
