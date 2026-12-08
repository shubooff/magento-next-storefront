import type { Metadata } from "next";
import { Suspense } from "react";

import { HOME_MAIN } from "@/components/cms/layout";
import { HomeContent } from "@/components/home/home-content";
import { JsonLd } from "@/components/seo/json-ld";
import { HoleBoundary } from "@/components/shell/hole-boundary";
import { pageMetadata } from "@/lib/seo/metadata";
import { siteSeo } from "@/lib/seo/site";
import { organizationJsonLd, webSiteJsonLd } from "@/lib/seo/structured-data";
import { storeFromRootParams } from "@/lib/store/root";

/** The store's default title and description, canonical to "/" (spec 03, section 6). */
export async function generateMetadata(): Promise<Metadata> {
  const site = await siteSeo(await storeFromRootParams());
  return pageMetadata(site, { title: null, description: "", path: "/" });
}

/** The shop and its search as structured data (spec 03, section 6); it never fails. */
async function HomeStructuredData() {
  const { origin, name } = await siteSeo(await storeFromRootParams());
  return <JsonLd data={[organizationJsonLd(origin, name), webSiteJsonLd(origin, name)]} />;
}

async function Home() {
  return <HomeContent store={await storeFromRootParams()} />;
}

// The CMS home page (P3-9; spec 04, section 2), prerendered whole. Its content has no Suspense
// boundary, so React writes it in place before the footer instead of moving it in after the first
// paint (#334, D-112). A failing block renders empty (`guarded()`), and the region's error boundary
// shows the retry for an error in the browser (spec 00, rule 21); when Magento cannot answer the
// page's own reads while it is prerendered, the prerender fails (D-112). Full width (`data-bleed`): its blocks are bands across the window, each
// with its content in the page column (the Home boards, DS-11).
export default function HomePage() {
  return (
    <main data-template="home" data-bleed="" className={HOME_MAIN}>
      <HoleBoundary>
        <Home />
      </HoleBoundary>
      <Suspense fallback={null}>
        <HomeStructuredData />
      </Suspense>
    </main>
  );
}
