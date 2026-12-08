import type { Metadata } from "next";

import { translator } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import { storeFromRootParams } from "@/lib/store/root";

/** Search pages are `noindex, follow` and have no canonical URL (spec 03, section 5). */
export async function searchMetadata(): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  const t = translator(site.locale);
  return pageMetadata(site, {
    title: t("search.title"),
    description: "",
    path: null,
    noindex: true,
  });
}
