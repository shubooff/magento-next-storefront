import type { CartFieldsFragment } from "@/lib/graphql/graphql";

import type { Cart, CartLine } from "./types";

/** Magento's cart document as the cart views read it (spec 05, section 4.1). */
export function toCart(cart: CartFieldsFragment): Cart {
  const lines = (cart.itemsV2?.items ?? []).flatMap((item): CartLine[] => {
    if (!item?.uid || !item.product?.sku) return [];
    const variant = "configured_variant" in item ? item.configured_variant : null;
    const image = variant?.small_image?.url ? variant.small_image : item.product.small_image;
    const options =
      "bundle_options" in item
        ? (item.bundle_options ?? []).flatMap((option) =>
            option ? [{ label: option.label, value: bundleValues(option.values) }] : [],
          )
        : "links" in item
          ? downloadLinks(item.links)
          : "configurable_options" in item
            ? (item.configurable_options ?? []).flatMap((option) =>
                option ? [{ label: option.option_label, value: option.value_label }] : [],
              )
            : "customizable_options" in item
              ? (item.customizable_options ?? []).flatMap((option) =>
                  option
                    ? [
                        {
                          label: option.label,
                          value: (option.values ?? [])
                            .map((value) => value?.label || value?.value || "")
                            .filter(Boolean)
                            .join(", "),
                        },
                      ]
                    : [],
                )
              : [];
    const errors = (item.errors ?? []).flatMap((error) => (error?.message ? [error.message] : []));
    if (item.not_available_message && !errors.includes(item.not_available_message)) {
      errors.push(item.not_available_message);
    }
    return [
      {
        uid: item.uid,
        sku: item.product.sku,
        variantSku: variant?.sku ?? null,
        name: item.product.name ?? item.product.sku,
        urlKey: item.product.url_key ?? null,
        image: image?.url ? { url: image.url, label: image.label ?? "" } : null,
        options,
        quantity: item.quantity,
        unitPrice: item.prices?.price_including_tax.value ?? 0,
        rowTotal: item.prices?.row_total_including_tax.value ?? 0,
        errors,
      },
    ];
  });
  return {
    quantity: cart.total_quantity,
    lines,
    coupons: (cart.applied_coupons ?? []).flatMap((coupon) => (coupon?.code ? [coupon.code] : [])),
    subtotal: cart.prices?.subtotal_including_tax?.value ?? null,
    discounts: (cart.prices?.discounts ?? []).flatMap((discount) =>
      discount?.amount.value != null
        ? [{ label: discount.label, amount: discount.amount.value }]
        : [],
    ),
    total: cart.prices?.grand_total?.value ?? null,
  };
}

/** A bundle item's chosen selections, "2 × Merino Hiking Socks, Arc Earrings", as Magento names them. */
function bundleValues(values: readonly ({ label: string; quantity: number } | null)[]): string {
  return values
    .flatMap((value) =>
      value ? [value.quantity === 1 ? value.label : `${value.quantity} × ${value.label}`] : [],
    )
    .join(", ");
}

/** A downloadable line's links, one option without a label: the product's links' titles. */
function downloadLinks(links: readonly ({ title: string | null } | null)[] | null) {
  const titles = (links ?? []).flatMap((link) => (link?.title ? [link.title] : []));
  return titles.length > 0 ? [{ label: "", value: titles.join(", ") }] : [];
}
