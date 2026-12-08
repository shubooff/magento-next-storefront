import type { ProductTile } from "@/lib/catalog/types";
import { formatMoney } from "@/lib/format/money";
import type { MoneyFormat } from "@/lib/format/money";
import type { Translate } from "@/lib/i18n/messages";

/**
 * The block's products with their prices, as the design system's SpecTable (`nl-spec`) the Studio
 * board draws under its text: each name, muted, beside Magento's price in the figure face, between
 * hairlines ("From" where the price varies). Nothing without products.
 */
export function ProductPrices({
  products,
  money,
  t,
}: {
  products: readonly ProductTile[];
  money: MoneyFormat;
  t: Translate;
}) {
  const priced = products.filter((product) => product.price);
  if (priced.length === 0) return null;
  return (
    <table
      data-slot="media-text-prices"
      className="w-full border-collapse text-[13px] leading-[18px] [&_td]:border-t [&_td]:py-[7px] [&_th]:border-t [&_th]:py-[7px] [&_tr:last-child>*]:border-b"
    >
      <tbody>
        {priced.map((product) => {
          const price = product.price!;
          const from = price.maximum > price.minimum;
          return (
            <tr key={product.uid}>
              <th
                scope="row"
                className="w-2/5 pe-3 text-left align-top font-normal text-muted-foreground"
              >
                {product.name}
              </th>
              <td className="figure align-top wrap-anywhere">
                {from ? `${t("product.priceFrom")} ` : null}
                {formatMoney(price.minimum, money)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
