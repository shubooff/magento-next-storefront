import { CMS_PAGE_WIDE } from "@/components/cms/layout";
import { CmsPageView } from "@/components/cms/cms-page";
import { translator } from "@/lib/i18n/messages";
import { storeFromRootParams } from "@/lib/store/root";
import { getStoreConfig } from "@/lib/store/server";
import { BOARD_PAGE } from "@/tests/fixtures/cms/board-page";

// The canvas's "CMS page · customer service" (design/manifest.ts, spec 11; DS-11): a page built from
// blocks, rendered as the CMS route renders one (`CmsPageView` in its `<main>`), with the boards'
// own words, so the design checks compare it without a Magento change. Fully static, with no
// Suspense boundary around the page, as the route is (D-112).

export const ensureStatic = "navigation";

async function Page() {
  const store = await storeFromRootParams();
  const config = await getStoreConfig(store);
  return <CmsPageView page={BOARD_PAGE} store={store} t={translator(config.locale)} />;
}

export default function CmsPageBoardFixture() {
  return (
    <main data-template="cms" className={CMS_PAGE_WIDE}>
      <Page />
    </main>
  );
}
