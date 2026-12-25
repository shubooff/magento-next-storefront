import type { ComponentProps } from "react";

import { FilterPanel } from "@/components/listing/filter-panel";
import { Hole } from "@/components/shell/hole";
import type { MoneyFormat } from "@/lib/format/money";
import type { StoreContext } from "@/lib/store/request";
import { getStoreConfig } from "@/lib/store/server";

type PanelProps = Omit<ComponentProps<typeof FilterPanel>, "money">;

async function LateFilters({ store, ...panel }: PanelProps & { store: StoreContext }) {
  // Only what the panel's client code needs of the config goes to the browser.
  const { locale, currency } = await getStoreConfig(store);
  return <FilterPanel {...panel} money={{ locale, currency }} />;
}

/**
 * A listing's filter panel, in place with no boundary of its own: a group the shopper opens or closes
 * before the app's scripts run must stay so, and a stand-in that the real panel replaces loses it
 * (#748). `money` is the frame's own read of the store config (`storeChrome`), which it waits for
 * anyway. Only when that read failed (null) is the panel a hole over a second read, whose failure
 * degrades the panel alone.
 */
export function ListingFilters({
  store,
  money,
  ...panel
}: PanelProps & { store: StoreContext; money: MoneyFormat | null }) {
  if (money) return <FilterPanel {...panel} money={money} />;
  return (
    <Hole fallback={<FilterPanel {...panel} money={null} />}>
      <LateFilters {...panel} store={store} />
    </Hole>
  );
}
