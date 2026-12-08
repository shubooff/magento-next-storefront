import { BundleOptionsForm } from "@/components/product/bundle-options";
import { DownloadableOptionsForm } from "@/components/product/downloadable-options";
import { GroupedOptionsForm } from "@/components/product/grouped-options";
import type {
  BundleOptions,
  DownloadableOptions,
  GroupedOptions,
  ProductPrices,
} from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";

/**
 * The option form of a bundle, grouped or downloadable product, by type. Without `prices` (the
 * hole's fallback, or a failed price read) it shows the options without their listed prices.
 */
export function PurchaseOptionsForm({
  options,
  prices,
  money,
}: {
  options: BundleOptions | GroupedOptions | DownloadableOptions;
  prices: Pick<ProductPrices, "children" | "options"> | null;
  money: MoneyFormat | null;
}) {
  switch (options.kind) {
    case "bundle":
      return <BundleOptionsForm options={options} prices={prices?.options ?? null} money={money} />;
    case "grouped":
      return (
        <GroupedOptionsForm options={options} prices={prices?.children ?? null} money={money} />
      );
    case "downloadable":
      return (
        <DownloadableOptionsForm options={options} prices={prices?.options ?? null} money={money} />
      );
  }
}
