"use client";

import { OptionExtra } from "@/components/product/option-parts";
import { useChoice } from "@/components/product/purchase-choice";
import { useTranslator } from "@/components/shell/locale-provider";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { DownloadableChoice } from "@/lib/catalog/product-choice";
import type { DownloadableOptions, OptionPrice } from "@/lib/catalog/types";
import type { MoneyFormat } from "@/lib/format/money";

/**
 * A downloadable product's links (spec 03, section 4.1): checkboxes with Magento's per-link prices
 * when the links are bought separately, otherwise the list of what the product includes; then the
 * titles of its samples. `prices` is null until the price entry is read.
 */
export function DownloadableOptionsForm({
  options,
  prices,
  money,
}: {
  options: DownloadableOptions;
  prices: readonly OptionPrice[] | null;
  money: MoneyFormat | null;
}) {
  const t = useTranslator();
  const [choice, setChoice] = useChoice<DownloadableChoice>();
  const chosen = new Set(choice);
  const title = options.title || t("product.downloadsIncluded");
  return (
    <div data-slot="product-options" data-kind="downloadable" className="flex flex-col gap-4">
      {options.separately ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">{title}</legend>
          {options.links.map((link) => (
            <Label key={link.uid} variant="choice" data-slot="option-value" data-value={link.uid}>
              <Checkbox
                name="links"
                value={link.uid}
                checked={chosen.has(link.uid)}
                onChange={(event) => {
                  const { checked } = event.target;
                  setChoice((current) =>
                    checked ? [...current, link.uid] : current.filter((uid) => uid !== link.uid),
                  );
                }}
              />
              <span>{link.title}</span>
              <OptionExtra
                price={prices?.find((price) => price.uid === link.uid) ?? null}
                money={money}
                t={t}
              />
            </Label>
          ))}
        </fieldset>
      ) : (
        <section className="flex flex-col gap-1 text-sm">
          <h2 className="font-medium">{title}</h2>
          <ul data-slot="downloadable-links" className="ml-5 list-disc">
            {options.links.map((link) => (
              <li key={link.uid}>{link.title}</li>
            ))}
          </ul>
        </section>
      )}
      {options.samples.length > 0 && (
        <section className="flex flex-col gap-1 text-sm">
          <h2 className="font-medium">{t("product.samples")}</h2>
          <ul data-slot="downloadable-samples" className="ml-5 list-disc text-muted-foreground">
            {options.samples.map((sample, index) => (
              // Titles need not be unique; the order is Magento's and fixed.
              <li key={`${index}-${sample}`}>{sample}</li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
