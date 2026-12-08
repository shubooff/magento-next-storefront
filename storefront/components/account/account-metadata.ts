import type { Metadata } from "next";

import { translator } from "@/lib/i18n/messages";
import type { MessageKey } from "@/lib/i18n/translate";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import { storeFromRootParams } from "@/lib/store/root";

/** An account page's metadata: its title, never indexed, no canonical URL (spec 05 section 5). */
export async function accountMetadata(title: MessageKey): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, {
    title: translator(site.locale)(title),
    description: "",
    path: null,
    noindex: true,
  });
}
