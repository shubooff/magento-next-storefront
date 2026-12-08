import { env } from "@/lib/config/env";
import { sitemapResponse } from "@/lib/sitemap/respond";
import { getProductShardStarts } from "@/lib/sitemap/server";
import { sitemapIndex, XML_HEADERS } from "@/lib/sitemap/xml";
import { storeFromHost } from "@/lib/store/request";

// The sitemap index (spec 02, section 9): one product shard per 5,000 product URLs, then the
// category and CMS shards, served by app/sitemap/[...shard]/route.ts.
export function GET(request: Request): Promise<Response> {
  return sitemapResponse(async () => {
    const store = storeFromHost(request.headers.get("host"));
    const productShards = (await getProductShardStarts(store)).map(
      (_, index) => `sitemap/products/${index + 1}.xml`,
    );
    const paths = [...productShards, "sitemap/categories.xml", "sitemap/cms.xml"];
    return new Response(sitemapIndex(env.storefrontOrigin, paths), { headers: XML_HEADERS });
  });
}
