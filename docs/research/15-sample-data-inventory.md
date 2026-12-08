# 15 — What Magento's sample data covers

Date: 2026-11-20. Purpose: list every case Magento's core sample data puts into a store, with counts, so that the project's own demo catalogue (`Shubo_SampleCatalog`, spec 08 section 7, D-044) covers each of them. Nothing here is a design; the replacement is designed in spec 08.

**How this was read.** Read-only, nothing modified:

- **[F] fixtures:** the CSV fixtures of the 19 `magento/module-*-sample-data` packages (100.4.x) and `magento/sample-data-media`, as installed by `cli/setup` under `magento/vendor/magento/` of the main checkout. Rows were counted with a short Python script (header excluded).
- **[DB] installed:** `SELECT` queries through `cli/docker/db` against the local `m2next` database, as `cli/setup` installed it in P0-2 (2026-11-19), plus what P0-4 and P0-7 added by hand (5 custom URL rewrites, 1 test customer, which are not sample data and are left out of the counts below).
- **[S] source:** reading the packages' PHP (for swatches) and core `module-catalog-graph-ql` (for the schema note at the end).

Where [F] and [DB] differ, both are given: sample data reported "installed with errors" in P0-2 (STATUS, 2026-11-19), and two of its modules did not land at all.

## 1. Packages

`module-bundle`, `-catalog-rule`, `-catalog`, `-cms`, `-configurable`, `-customer`, `-downloadable`, `-grouped-product`, `-msrp`, `-offline-shipping`, `-product-links`, `-review`, `-sales-rule`, `-sales`, `-swatches`, `-tax`, `-theme`, `-widget`, `-wishlist` (each `-sample-data`), plus `module-sample-data` (the framework) and `sample-data-media` (770 files, 81 MB). `-theme` only sets Luma's theme configuration and styles; it has no data a headless storefront uses.

## 2. Catalogue

### 2.1 Product types

| Type | [F] | [DB] | Notes |
|---|---|---|---|
| Configurable | 147 | 147 | All apparel (tops, bottoms), axes `size` × `color`. Variants per product: 15 (93 products), 12 (23), 6 (18), 5 (11), 9 (1), 4 (1). 135 products have 3 colours, 12 have 1. |
| Simple, not visible individually (configurable children) | 1,847 | 1,847 | qty 100 each, all in stock |
| Simple, visible (gear: bags, fitness equipment, watches) | 32 | 32 | |
| Simple, not visible (bundle and grouped components) | 12 | 12 | Stasis ball colours, yoga straps |
| Bundle | 1 | 1 | "Sprite Yoga Companion Kit": 3 options, all radio, dynamic price |
| Grouped | 1 | 1 | "Set of Sprite Yoga Straps": 3 children |
| Downloadable | 6 | **0** | Training videos: 5 with one link, 1 with three links bought separately; samples titled "Trailers". **Did not install locally** (cause not investigated). |
| Virtual | 0 | 0 | |
| **All** | 2,046 | **2,040** | Visible individually: 187 [F], 181 [DB] |

### 2.2 Attributes, attribute sets, filters

- **Attribute sets:** 8 product sets [DB]: Default, Top, Bottom, Gear, Bag, Sprite Stasis Ball, Sprite Yoga Strap, Downloadable.
- **Attributes added:** 23 [F] (14 from the catalogue package, 8 from the configurable package, 1 downloadable), some defined twice with different option lists (`material`, `size`).
  - Input types: select (`color`, `size`, `format`), multiselect (`activity`, `material`, `style_bags`, `style_bottom`, `style_general`, `strap_bags`, `features_bags`, `gender`, `category_gear`, `sleeve`, `collar`, `pattern`, `climate`), yes/no (`eco_collection`, `performance_fabric`, `erin_recommends`, `new`, `sale`).
  - Option counts: from 3 (`format`) to 26 (`style_general`); `color` 12, apparel `size` 14 (XS–XL and waist sizes 28–36).
- **Layered-navigation filters:** 23 filterable attributes [DB] (all of the above plus core `price` and `manufacturer`), every one `is_filterable = 1` ("with results"), none filterable in search results.
- **Swatches** [S]: `color` becomes a **visual swatch with hex values** (a fixed colour map in the package; unknown names fall back to white), `size` a **text swatch**. No swatch uses an image.

### 2.3 Category tree

[DB]: 40 categories including the two roots: 8 at level 2, 18 at level 3, 12 at level 4. So the deepest is three levels below the store's root (Men → Tops → Jackets).

- Menu: Women, Men (each with Tops, 4 leaves, and Bottoms, 2 leaves), Gear (Bags, Fitness Equipment, Watches), Training (Video Download), What's New, Sale.
- Hidden from the menu (`include_in_menu = 0`): Promotions (Women Sale, Men Sale, Pants, Tees) and Collections (New Luma Yoga Collection, Erin Recommends, Performance Fabrics, Eco Friendly, and two CMS-only collection pages).
- Display modes: every top-level category is `PAGE` (shows a CMS block only, through a widget); leaves are anchor categories showing products. No category has its own image; landing visuals live in CMS blocks.
- Products sit in 1 category (58 configurables), 3 (44), 4 (39) or 5 (6) [F].

### 2.4 Images

- **Product images:** 725 files in `catalog/product`, 73 MB, JPEG at 1274 × 1580 px. 3,416 media-gallery values [DB]. Every product has base, small and thumbnail roles; 797 also have 1–4 additional images (2 for 480 of them). Configurable children reuse their parent's colour image, so the visible products reference 398 distinct images.
- **CMS images:** 40 files in `wysiwyg/` (home, category landings, sale banners, gift-card art).
- **Downloadable files:** 3 files, 7.4 MB (MP4 trailers).
- No swatch images, no category images.

### 2.5 Prices

| Case | Count | Source |
|---|---|---|
| Special price | 6 gear products, no date range | [DB]; from the gear CSVs' `special_price` column |
| Tier prices | 0 | [DB] |
| Customer group prices | 0 | [DB] (the four core groups exist: NOT LOGGED IN, General, Wholesale, Retailer) |
| MSRP / minimum advertised price | 12 products | [F] [DB] |
| Catalog price rule | 1: 20 % off women's and men's pants | [F] [DB] |
| Cart rules | 4: buy 3 tees get the 4th free (`buy_x_get_y`); free shipping from $50; 20 % off from $200; coupon `H20` (70 % off a water bottle) | [F] [DB]; only one rule uses a coupon |
| Price range across configurables | $18–$99 | [F] |

### 2.6 Stock

All 2,040 products are in stock with qty 100, stock managed, no backorders [DB]. **No out-of-stock, low-stock or backorder case exists**, and no minimum, maximum or increment on sale quantities.

### 2.7 Product relations

[DB] links: related 453, up-sell 325, cross-sell 704, grouped (super) 3. [F] row counts per package: catalogue 21 related / 13 up-sell / 29 cross-sell, configurable 98 / 43 / 147, product-links 21 / 13 / 29 (the same rows again), bundle and grouped 1 each, downloadable 6 / 6.

### 2.8 Reviews and ratings

[F]: 500 reviews over 181 SKUs, one rating code ("Rating"), values 1–5 (22 / 71 / 123 / 155 / 129). [DB]: 346 reviews on 125 products (the rows for products that did not install were skipped). Four rating codes exist [DB] (core's Quality, Value, Price plus "Rating"); only "Rating" has votes. All reviews are approved.

## 3. Customers, orders, wishlist

| Case | [F] | [DB] |
|---|---|---|
| Customer | 1 (`roni_cost@example.com`, US, Michigan, password in the CSV) | 1 |
| Address | 1, default billing and shipping | 1 |
| Orders | 2, check/money order, flat rate, configurable items | 2 orders, 2 invoices, 2 shipments |
| Refund | 1 of the 2 orders | 1 credit memo |
| Wishlist | 1, 7 items | **0** (did not install) |

The customer's password is committed in the CSV. The replacement must not do that (spec 08 section 7).

## 4. Content

- **CMS pages:** 4 [F] (home, about us, customer service, privacy policy) on top of core's 404 and "enable cookies" pages: 6 [DB]. Plain HTML, no Page Builder markup.
- **CMS blocks:** 17 [F] [DB]: footer links, contact info, five "left menu" blocks, seven category landing blocks, home page block, two collection blocks, login info.
- **Widgets:** 17 widget instances, all of type `cms_static_block`, placing those blocks into Luma layout containers (`sidebar.main`, `content.top`, `cms_footer_links_container`). Without Luma's layout they do nothing; the headless storefront never renders them.
- **Theme:** Luma's design configuration and a stylesheet; nothing a headless storefront reads.

## 5. Tax, shipping, stores

- **Tax:** classes Taxable Goods (product) and Retail Customer (customer), both core. 1 rate added (US, Michigan, 8.25 %) and 1 rule, on top of core's two US rates: 3 rates [DB].
- **Shipping:** 9 table-rate rows (US; Alaska and Hawaii dearer; three subtotal tiers). Whether table rates are switched on is store configuration, not data.
- **Websites and stores:** one website, one store, one store view. No store-view-specific values.
- **URL rewrites** created by sample data: 38 category, 181 product, 6 CMS-page [DB]. No custom rewrites and no redirects.

## 6. Cases sample data does not have, which the specs use

Read from specs 03, 05 and 06: tier prices ("listed when present", spec 03 section 4), customer group prices, a special price with dates, sold-out products and sold-out variants ("only N left", the three option states, D-039), backorders, sale-quantity limits (cart errors, spec 05), custom options (`entered_options`, spec 05 section 4.4), bundle options of every input type (select, radio, checkbox, multi-select, with user-defined quantity; spec 03 section 4.1), downloadable links bought separately with samples (did not install here), virtual products (a virtual-only cart skips delivery, spec 06), image swatches, category images, a disabled category, an empty category, and more than one customer.

## 7. Note: the catalogue shapes the GraphQL schema

[S] `Magento\CatalogGraphQl\Model\Config\FilterAttributeReader` adds every filterable product attribute as a field of `ProductAttributeFilterInput`, and `AttributeReader` adds every product attribute as a field of the product types when `web_api/graphql/include_dynamic_attributes_as_entity_type_fields` is on. So the schema that task P1-3 pulls and commits depends on which attributes the catalogue defines: replacing sample data after P1-3 would change `schema.graphql`. This is why the roadmap puts P1-15 before P1-3.
