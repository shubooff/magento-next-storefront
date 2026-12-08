# ProductCard

A product in a listing: image, colour swatches, name, key attributes, price and stock, in a hairline grid with its neighbours. The image morphs into the product page's gallery with a view transition.

- Provide: `name`, `href`, `attributes` (one or two key facts from Magento: material, fit), `price` (Price props), `stock` (StockBadge props), optional `swatches` (`name`, `colour` from Magento's swatch data), `moreSwatches`, `swatchesLabel`, and `badge` (New, −30 %).
- Cards sit in a grid that shares 1 px `border` rules (`.nl-cards`); no gaps, shadows or rounded corners.
- The name wraps in full; never clamp a product name.
- `ProductCardSkeleton` has the same dimensions for the streamed hole.
- The image is a 4:5 slot until DS-4 supplies product photography.
