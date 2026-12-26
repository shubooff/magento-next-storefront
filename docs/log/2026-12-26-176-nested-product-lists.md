### 2026-12-26 — #176 Nested product lists: measured, no limit built

**Task.** Measure what documents that nest product lists cost Magento, and propose. Nothing in Magento is changed. The proposal is on #176; the coordinator took it as recommended: nothing now (D-247).

**Measured** on a GitHub runner's Magento 2.4.9 (demo catalogue, 161 products in the root category), with a temporary spec that is gone (run 51912732901, whose red result is how the spec printed its numbers). Each document ran once in a PHP process of its own with a web request's 756 MB, stopped after 30 s of CPU time; those that ended were also sent over HTTP.
- **A category's products inside a product, again and again:** two lists deep at most 2.0 s (100 a page). Three deep: 0.9 s at 5 a page, 11.7 s at 20, stopped after 47.7 s at 100. Four deep at 20 a page: memory exhausted after 30 s, 36,103 SQL statements.
- **Variants, bundle and grouped items:** cheap. All 161 products with their variants: 1.5 s, 93 MB.
- **Production mode:** core let 6 and 7 lists deep at 5 a page through, and both exhausted the memory after about 44 s. Its depth limit (20) and complexity limit (1000) do not multiply by the page size, developer mode applies neither, and stock configuration sets no maximum page size.
- **Over HTTP** an exhausted request answered status 200 (developer mode).

**The storefront's 86 operations** (read from the source against `schema.graphql`): no document asks for a category's `products`; the deepest are products in products (`Product`, `ProductPrices`, `ProductStock`, `ProductRails`); the largest has 150 fields.

**Changed:** spec 08 section 2.3 says what was measured; D-247.

**Not verified:** the numbers of a larger catalogue, or of staging's smaller server. The linked lists beside category products: the first 20 products of the measured list have no related products, so those two documents showed nothing. The paths to `/graphql` were read in the committed configuration and the recorded checks (P1-14), not probed again. Whether Magento's own `graphql/validation/maximum_page_size` reaches a category's nested `products` was not tried.

**Later:** if the storefront ever needs such a document, `check:graphql` could refuse a third nested list in our own documents without touching Magento.
