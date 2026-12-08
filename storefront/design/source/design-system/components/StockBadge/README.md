# StockBadge

The stock state of a product or variant, as Magento reports it, always as an icon and words.

- Provide: `status` (`in`, `low`, `out`, `backorder`) and `label` from the catalogue ("In stock", "Only {count} left", "Out of stock", "Ships in 2 weeks").
- `in`: `success` tint with `circle-check`. `low`: `warning` tint with `triangle-alert`. `out`: outline with `circle-x` (not an error). `backorder`: `secondary` with `clock`.
- The storefront never computes stock; the count is Magento's.
