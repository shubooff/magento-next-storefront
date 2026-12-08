# Shubo_ContentGraphQl — the published block trees in GraphQL

The storefront reads CMS content through GraphQL only. This module adds the published block tree that
`Shubo_Content` stores to core's `CmsPage` and `CmsBlock` types, their IDs, and the product attribute
`content_block`. Design: `docs/specs/04-cms.md`, sections 2 and 3.2, and D-083.

## Fields

```graphql
type CmsPage  { page_id: Int  blocks_json: String  blocks_version: Int  blocks_revision: Int  updated_at: String }
type CmsBlock { block_id: Int blocks_json: String  blocks_version: Int  blocks_revision: Int  updated_at: String }
interface ProductInterface { content_block: CmsBlock }
```

- They answer through `cmsPage`, `cmsBlocks` and `route` (core's resolvers put `page_id` and `block_id` in their
  values; `EntityId` exposes them).
- `blocks_*` and `updated_at` are the **published** tree only (`PublishedTreeField`, reading through
  `Shubo\Content\Model\PublishedTrees`, which selects the published columns). A page or block never published
  answers `null`; a draft is never returned. `updated_at` is when the tree was published.
- `Model/PublishedTreeBatch.php` is the request-scoped provider: the pages and blocks of one round of resolving are
  read in one query per entity type. A new round reads again, so a long-lived process (a test, an application
  server) does not answer a request with an earlier request's tree.
- `cmsBlocks` by identifier answers with the store view's own active block before one for All Store Views
  (`Plugin/StoreViewBlockFirst.php` on core's block data provider, through `Shubo\Content\Model\ServedBlock`; D-114,
  D-119), as Magento's own block loading does.
- `content_block` reads the block like `cmsBlocks` (core's block data provider: active, assigned to the store) and
  answers `null` otherwise. `ContentBlockIdentity` adds `cms_b`, `cms_b_<id>` and `cms_b_<identifier>` to the
  response's cache tags, so a publish of the block purges the cached product response in Varnish and, through
  `Shubo_NextCache`, on the storefront.
- Pages and blocks are cached by core's tags (`cms_p_<id>`, `cms_b_<id>`, `cms_b_<identifier>`), which
  `Shubo_Content`'s publish cleans.

## The attribute `content_block`

`Setup/Patch/Data/AddContentBlockAttribute.php` (revertable): a product attribute of type `int`, a select of CMS
blocks (core's category "CMS block" source), store-view scope, in the "Content" group of every attribute set. It is
a system attribute and not visible on the front, filterable, comparable, sortable or used in listings: with any of
those, Magento's dynamic attribute reader (`web_api/graphql/include_dynamic_attributes_as_entity_type_fields`, on
by default) would add `content_block` to `ProductInterface` a second time, as a scalar.

## Tests

- `cli/test integration`: `Test/Integration/PublishedTreeTest.php`, through Magento's GraphQL controller against the
  test database: `cmsPage`, `cmsBlocks`, `route` and a product's `content_block` answer the published tree and
  never a draft (a draft after the publish, a draft only, no document), a page and a block with the same ID keep
  their own trees, a later request sees the next publish, an inactive or missing block is `null`, and the
  attribute's settings.
- `cli/test unit`: the batch provider and the product field's cache tags.
