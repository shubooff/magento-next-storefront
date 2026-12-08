import { connection } from "next/server";

import { Header } from "@/components/header/header";
import type { NavCategory } from "@/lib/catalog/types";
import { MagentoUnavailable } from "@/lib/magento/magento";

// The shop header with a menu read that fails at request time (#270's review; rule 21), for
// tests/e2e/shell-variants.spec.ts: the two holes on that one read show one error box at any width.

async function failingNavigation(): Promise<NavCategory[]> {
  await connection();
  throw new MagentoUnavailable("Fixture: the menu is unavailable", { operation: "fixture" });
}

export default function FailedMenuFixture() {
  const navigation = failingNavigation();
  // Both holes handle the rejection; this keeps the runtime from reporting it before they do.
  navigation.catch(() => {});
  return (
    <main data-testid="failed-menu">
      <Header
        navigation={navigation}
        extras={Promise.resolve([])}
        chrome={{
          locale: "en",
          name: "North Loom",
          seo: {
            defaultTitle: null,
            titlePrefix: null,
            titleSuffix: null,
            defaultDescription: null,
          },
        }}
      />
    </main>
  );
}
