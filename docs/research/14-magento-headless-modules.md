# 14 — Magento side of the headless build: verified technical design

Date: 2026-11-19. Scope: Magento Open Source 2.4.9 as GraphQL backend for the Next.js storefront (Georgia, GEL, ka_GE).

**How to read this.** Every claim is marked:

- **[V]** verified in source or a primary web page. Vendor paths are relative to `V/` = `<reference store>/vendor/magento/` (the read-only 2.4.9 reference install). `S/` = `<reference store>/`.
- **[I]** design decision or inference. Not proven by running code.

Nothing was executed against the reference project; no secrets were read. Web pages were read on 2026-11-19 through an automated reader, so version numbers quoted from them should be confirmed by eye before they drive a purchase or an image tag.

## Summary of decisions

| Topic | Decision |
|---|---|
| Queue transport | **No RabbitMQ.** A de-duplicating outbox table drained by a cron-started worker. The Magento `db` queue is supported and is the fallback option. [I, grounded in §1.3] |
| Base URLs | `web/*/base_url` stays on the Magento host (`api.`). Only `web/*/base_link_url` points at the storefront. [I, grounded in §3.1] |
| Email links | Keep core paths; mirror about seven paths on the storefront. Override no templates except possibly one. [I, §3.2] |
| Customer session length | `webapi/jwtauth/customer_expiration` (minutes). `oauth/access_token_lifetime/customer` does not affect JWTs. [V, §3.3] |
| GraphQL lock-down | Shared secret header checked in nginx on the original request URI, public exceptions for media, static and the two callbacks. [I, §3.4] |

---

# Part 1 — Cache-tag bridge

## 1.1 How invalidation works in core

### The event and its payload

- `clean_cache_by_tags` carries one argument, `object`. Listeners turn it into tags with `Magento\Framework\App\Cache\Tag\Resolver::getTags()`. [V `framework/App/Cache/Tag/Resolver.php`]
- The resolver picks a strategy: a custom strategy registered for the object's class or interface, else `getIdentities()` if the object implements `IdentityInterface`, else nothing. [V `framework/App/Cache/Tag/Strategy/Factory.php`, `Identifier.php`]
- Every model save and delete dispatches it: `AbstractModel::afterSave()` (line 865) and `afterDelete()` (line 915). **Both run inside the database transaction, before commit.** [V `framework/Model/AbstractModel.php`]
- Indexers and bulk code dispatch it with the shared `Magento\Framework\Indexer\CacheContext`, whose `getIdentities()` returns `<tag>_<id>` for registered entities plus bare registered tags. [V `framework/Indexer/CacheContext.php`]

### Who listens

| Listener | Event | Effect |
|---|---|---|
| `Magento\CacheInvalidate\Observer\InvalidateVarnishObserver` | `clean_cache_by_tags` (+ several others) | If FPC type is Varnish: sends PURGE with `X-Magento-Tags-Pattern` = `((^|,)TAG(,|$))` per tag. Synchronous, in the request. Returns early when `object` is not an object. [V `module-cache-invalidate/Observer/InvalidateVarnishObserver.php`, `Model/PurgeCache.php`, `etc/events.xml`] |
| `Magento\PageCache\Observer\FlushCacheByTags` | `clean_cache_by_tags`, `model_save_commit_after`, others | Only when FPC type is built-in: cleans the `full_page` cache by tags. [V `module-page-cache/Observer/FlushCacheByTags.php`, `etc/events.xml`] |
| GraphQL resolver cache | `clean_cache_by_tags` | Cleans `GRAPHQL_QUERY_RESOLVER_RESULT`. [V `module-graph-ql-resolver-cache/etc/events.xml`] |
| `Magento\Framework\App\Cache\FlushCacheByTags` (plugin on resource models, not an observer) | resource `save`/`delete` | Cleans only `block_html` and `collections` by tags. [V `framework/App/Cache/FlushCacheByTags.php`, `magento2-base/app/etc/di.xml:1358`] |

### Full-flush events

| Event | Dispatched by | Varnish effect |
|---|---|---|
| `adminhtml_cache_flush_system` | Admin "Flush Magento Cache"; `cache:clean` when no type is named or `full_page` is included; inline translation | purge `.*` [V `module-backend/Controller/Adminhtml/Cache/FlushSystem.php`, `Console/Command/CacheCleanCommand.php:35`, `module-cache-invalidate/Observer/FlushAllCacheObserver.php`] |
| `adminhtml_cache_flush_all` | Admin "Flush Cache Storage"; `cache:flush` | purge `.*` [V `module-backend/Controller/Adminhtml/Cache/FlushAll.php`, `Console/Command/CacheFlushCommand.php`] |
| `adminhtml_cache_refresh_type` | **Every** `Magento\PageCache\Model\Cache\Type::clean()` call, whatever the mode | purge `.*` [V `module-page-cache/Model/Cache/Type.php:51-55`] |

Two traps:

- `adminhtml_cache_refresh_type` fires on tag-scoped cleans too, which happen on every save when the built-in FPC is active (local development). Do not map this event to "flush everything". [V same file + `FlushCacheByTags` observer above]
- `clean_cache_after_reindex` and `catalogrule_after_apply` still have observers, but **nothing in 2.4.9 dispatches them**. [V grep of `V/**/*.php` for both names finds only `events.xml` entries]

### Indexers defer and merge their tags

- `Magento\Indexer\Model\Indexer\CacheCleaner` wraps every indexer's `executeFull`, `executeList` and `executeRow`; `Processor\CleanCache` wraps `updateMview` and `reindexAllInvalid`. They call `DeferredCacheCleaner::start()` before and `flush()` after. [V `module-indexer/Model/Indexer/CacheCleaner.php`, `Model/Processor/CleanCache.php`, `etc/di.xml:46-81`]
- While deferred, `CacheContext` registrations are held in `DeferredCacheContext` and committed when the outermost level ends. [V `module-indexer/Model/Indexer/DeferCacheCleaning.php`, `DeferredCacheContext.php`]
- `flush()` dispatches `clean_cache_by_tags` once with the shared context, **then empties the context**. A listener must resolve tags synchronously; keeping a reference to the object yields nothing later. It also dispatches when the context is empty. [V `module-indexer/Model/Indexer/DeferredCacheCleaner.php:71-80`]

### Which stock system is installed

Both. Open Source 2.4.9 ships and enables legacy `Magento_CatalogInventory` and MSI (74 `Magento_Inventory*` entries in the reference `config.php`, from `magento/inventory-metapackage`). [V `S/app/etc/config.php`, `S/composer.lock`]

### Tags per operation

| Operation | Tags emitted (source) |
|---|---|
| **Product save** (admin, REST, GraphQL areas) | `cat_p_<id>`. Plus `cat_c_p_<catId>` for affected categories when the category list changed. Plus `cat_c_p_<every category of the product>` when status or stock status changed. Plus `cat_p_new`, `rss_p_new` for new products or a changed `news_from_date`. Bare `cat_p` **only in the frontend area**. [V `module-catalog/Model/Product.php:2389-2422`] |
| …then its indexers (on save, or from cron every minute when "by schedule") | Price: `cat_p_<id>`. Product↔category: `cat_p_<ids>` and `cat_c_<affected category ids>`. EAV, flat: `cat_p_<id>`. Search index handler: `cat_c_<category ids of the indexed documents>`. [V `module-catalog/Model/Indexer/Product/Price.php:91-109`, `Indexer/Product/Category/Action/Rows.php:146-150,212-228`, `Indexer/Product/Eav.php`, `module-elasticsearch/Model/Indexer/IndexerHandler.php:189-207`, `module-indexer/etc/crontab.xml`] |
| Configurable child save | Also `cat_p_<parent id>`. [V `module-configurable-product/Plugin/Model/ResourceModel/Product.php:144`] |
| Admin mass attribute update | One dispatch of the shared context after `updateAttributes` / `updateWebsites`. [V `module-catalog/Plugin/Model/Product/Action/UpdateAttributesFlushCache.php`, `etc/adminhtml/di.xml:100`] |
| **Price change** | Same as product save. Special-price start and end dates: cron `catalog_index_refresh_price` runs hourly and, in the store's midnight hour, reindexes the affected products, which registers `cat_p_<id>`. Full price reindex: bare `cat_c` and `cat_p`. [V `module-catalog/etc/crontab.xml`, `Cron/RefreshSpecialPrices.php`, `Indexer/Product/Price.php:76-84`] |
| **Stock change, MSI** | `cat_p_<id>` and `cat_c_p_<category id>`, only for products whose salability changed. Triggered by the source-item sync indexer, by the reservations consumer (`UpdateIndexSalabilityStatus`) and by the SKU-list processor. Each call uses its own fresh context. [V `module-inventory-cache/etc/di.xml`, `Model/FlushCacheByCacheTag.php`, `Model/CacheFlushProcessor.php`] |
| **Stock change, legacy** | `cat_p_<ids>` (and parent ids), then a second dispatch adding `cat_c_<category ids>`, when stock status flips or qty is at or below the threshold. Full stock reindex: bare `cat_c`, `cat_p`. [V `module-catalog-inventory/Model/Indexer/Stock/CacheCleaner.php:83-97`, `Indexer/Stock.php:68-76`] |
| **Category save** | `cat_c_<id>`. Plus `cat_c_p_<id>` when data changed. Plus `cat_c_p_<each id on the path>` when `is_anchor` or `is_active` changed. Plus bare `cat_c` when new, deleted or `include_in_menu` changed. [V `module-catalog/Model/Category.php:1171-1192`] |
| **Category move** | Reindex of path and old parents → `cat_c_<ids>`; then a dispatch with the category's own identities. The bare `cat_c` clean at the end goes straight to the app cache, **not through the event**. [V `module-catalog/Model/Category.php:425-452`, `Indexer/Category/Product.php:90-93`] |
| **Product (un)assign** from the category form | Category indexer → `cat_c_<ids>`; no `cat_c_p_`. From the product form: `cat_c_p_<affected category ids>` from the product, then `cat_c_<ids>` from the indexer. [V `module-catalog/Model/ResourceModel/Category.php:486-496`, `Model/Category.php:1129-1150`, `Indexer/Category/Product/Action/Rows.php:149-151,174-181`] |
| **CMS page save** | `cms_p_<id>`. [V `module-cms/Model/Page.php:182-185`] |
| **CMS block save** | `cms_b_<id>` and `cms_b_<identifier>`. [V `module-cms/Model/Block.php:144-147`] |
| **Config save** | For a changed value: `gql_store_config_<storeId>` for every store in the saved scope (plus currency and country tags for those paths). The `controller_action_postdispatch_adminhtml_system_config_save` observer in CacheInvalidate receives no `object` and does nothing. [V `module-store/Model/Config/Cache/Tag/Strategy/StoreConfig.php`, `module-store-graph-ql/Model/Cache/Tag/Strategy/ConfigTagGenerator.php`, `module-store/etc/di.xml:454-466`, `InvalidateVarnishObserver.php`] |
| **Full reindex** | One dispatch per indexer with bare tags: `cat_p`, `cat_c`. [V `Indexer/Product/Price.php`, `Indexer/Category/Product.php:118-121`, `module-catalog-inventory/Model/Indexer/Stock.php`] |
| **Import** | Import only invalidates indexers that are not scheduled; cron `indexer_reindex_all_invalid` (every minute) then does a full reindex → bare `cat_p`, `cat_c`. With scheduled indexers the changelog is processed in batches of 1000 → up to thousands of `cat_p_<id>`. [V `module-import-export/Model/Import.php:760-780`, `module-indexer/etc/crontab.xml`, `framework/Mview/View.php:31`] |
| **Catalog rule apply** | Full rule reindex → `cat_c`, `cat_p`, `BLOCK_HTML`. Daily job `catalogrule_apply_all` at 01:00. Partial: `cat_p_<ids>`. [V `module-catalog-rule/Model/Indexer/AbstractIndexer.php:60-75`, `Indexer/Product/ProductRuleIndexer.php:18`, `etc/crontab.xml`] |
| URL rewrite save or delete | After commit: `cat_p_<id>`, `cat_c_<id>` or `cms_p_<id>` of the target entity. [V `module-url-rewrite/Model/UrlRewrite.php:180-228`, `module-catalog-url-rewrite/etc/di.xml:53-56`, `module-cms-url-rewrite/etc/di.xml:18-20`] |
| Currency rates save | Dispatch from `Magento\DirectoryGraphQl\Plugin\Currency`. [V `module-directory-graph-ql/Plugin/Currency.php:43-47`] |

## 1.2 Tag constants and what GraphQL responses carry

| Tag | Constant | File |
|---|---|---|
| `cat_p` | `Product::CACHE_TAG` | `V/module-catalog/Model/Product.php:65` |
| `cat_c_p` | `Product::CACHE_PRODUCT_CATEGORY_TAG` | `V/module-catalog/Model/Product.php:70` |
| `cat_c` | `Category::CACHE_TAG` | `V/module-catalog/Model/Category.php:73` |
| `cat_p_new` | `Block\Product\NewProduct::CACHE_TAG` | `V/module-catalog/Block/Product/NewProduct.php:26` |
| `cms_p` | `Cms\Model\Page::CACHE_TAG` | `V/module-cms/Model/Page.php:47` |
| `cms_b` | `Cms\Model\Block::CACHE_TAG` | `V/module-cms/Model/Block.php:32` |
| `gql_store_config` | `StoreGraphQl\…\ConfigIdentity::CACHE_TAG` | `V/module-store-graph-ql/Model/Resolver/Store/ConfigIdentity.php:17` |
| `gql_currency`, `gql_country` | `DirectoryGraphQl\…\Identity::CACHE_TAG` | `V/module-directory-graph-ql/Model/Resolver/Currency/Identity.php:18`, `Country/Identity.php:18` |
| `gql_media_gallery` | resolver-cache identity | `V/module-catalog-graph-ql/Model/Resolver/Cache/Product/MediaGallery/ResolverCacheIdentity.php:21` |
| `store`, `store_group`, `website` | model constants | `V/module-store/Model/Store.php:109`, `Group.php:30`, `Website.php:48` |
| `review_block` | `Review::CACHE_TAG` | `V/module-review/Model/Review.php:44` |
| `EAV_ATTRIBUTE`, `EAV_FORM` | | `V/module-eav/Model/Entity/Attribute.php:47`, `Cache/AttributesFormIdentity.php:19` |
| `BLOCK_HTML`, `FPC`, `CONFIG` | cache-type tags | `V/framework/App/Cache/Type/Block.php:24`, `module-page-cache/Model/Cache/Type.php:25`, `framework/App/Cache/Type/Config.php:28` |

**`X-Magento-Tags` on GraphQL responses** (set by `GraphQlCache\Controller\Plugin\GraphQl::afterRenderResult`, tags from the `@cache(cacheIdentity:)` class of each cached field): [V `module-graph-ql-cache/Controller/Plugin/GraphQl.php`, `Model/CacheableQueryHandler.php`]

| Query | Tags | Identity class |
|---|---|---|
| `products`, `CategoryInterface.products` | `cat_p`, `cat_p_<id>` per item; `cat_c`, `cat_c_<id>` when the result names categories | `V/module-catalog-graph-ql/Model/Resolver/Product/Identity.php` |
| `categories`, `categoryList`, `ProductInterface.categories` | `cat_c`, `cat_c_<id>` | `…/Resolver/Category/CategoriesIdentity.php` |
| `category` (deprecated) | `cat_c`, `cat_c_<id>` | `…/Category/CategoryTreeIdentity.php` |
| `cmsPage` | `cms_p`, `cms_p_<id>` | `V/module-cms-graph-ql/Model/Resolver/Page/Identity.php` |
| `cmsBlocks` | `cms_b`, `cms_b_<id>`, `cms_b_<identifier>` | `V/module-cms-graph-ql/Model/Resolver/Block/Identity.php` |
| `route`, `urlResolver` | product: `cat_p`, `cat_p_<id>`; category: `cat_c`, `cat_c_<id>`; CMS page: `cms_p`, `cms_p_<id>` | `V/module-catalog-url-rewrite-graph-ql/…/CatalogUrlResolverIdentity.php`, `V/module-cms-url-rewrite-graph-ql/…/CmsUrlResolverIdentity.php` |
| `storeConfig` | `gql_store_config`, `gql_store_config_<storeId>` | `V/module-store-graph-ql/Model/Resolver/Store/ConfigIdentity.php` |

Consequences for the storefront:

- **`cat_c_p_<id>` never appears on a GraphQL response.** It is emitted on invalidation only. The storefront must add it itself to anything that lists a category's products. [V identity classes above; I]
- Magento's VCL removes `X-Magento-Tags` from the response unless the debug header is present, so in production the storefront cannot read tags from the response. It must derive them from the data (ids, identifiers). [V `module-page-cache/etc/varnish7.vcl:226-230`; I]
- Every entity-specific tag has a bare sibling (`cat_p`, `cat_c`, `cms_p`, `cms_b`) on responses. Tag cached entries with both; the bridge then collapses a storm to the bare tag with no translation table. [I]

## 1.3 Transport: db queue, RabbitMQ or an outbox table

### What core offers

- **The `db` connection is supported and is the default.** `DefaultValueProvider::getConnection()` returns `queue/default_connection` if set, else `stomp` or `amqp` if configured in `env.php`, else `db`. `Magento_MysqlMq` is enabled in the reference install. RabbitMQ is not required. [V `framework-message-queue/DefaultValueProvider.php`, `S/app/etc/config.php:233`, `module-mysql-mq/etc/di.xml`]
- No core `queue_*.xml` names a connection; all rely on that default. [V grep of `V/**/queue_{topology,publisher,consumer}.xml` for `connection=` finds nothing]
- Adobe's page agrees: `connection` may be `amqp`, `stomp` or `db`; when omitted it is resolved from `env.php`, falling back to `db`. [V https://developer.adobe.com/commerce/php/development/components/message-queues/configuration]
- Storage: tables `queue`, `queue_message`, `queue_message_status`. [V `module-mysql-mq/etc/db_schema.xml`]
- File conventions (example in core): `communication.xml` (topic and payload type), `queue_publisher.xml`, `queue_topology.xml` (exchange `magento`, binding topic → queue), `queue_consumer.xml` (`name`, `queue`, `handler`, optional `consumerInstance`, `connection`, `maxMessages`, `maxIdleTime`, `sleep`, `onlySpawnWhenMessageAvailable`). [V `module-catalog/etc/{communication,queue_publisher,queue_topology,queue_consumer}.xml`, `framework-message-queue/etc/consumer.xsd:25-29`, `queue_base.xsd`]
- Running consumers: cron job `consumers_runner` (group `consumers`, every minute) starts `bin/magento queue:consumers:start <name> --single-thread --max-messages=N` for each consumer. `env.php` keys: `cron_consumers_runner/cron_run` (default true), `max_messages` (10000), `consumers` (allow-list), `multiple_processes`. A consumer is only spawned when its queue has messages unless `queue/only_spawn_when_message_available` is turned off (default on). [V `module-message-queue/Model/Cron/ConsumersRunner.php`, `etc/crontab.xml`; https://experienceleague.adobe.com/en/docs/commerce-operations/configuration-guide/message-queues/manage-message-queues]
- Once running, a consumer polls: `queue/consumers_wait_for_messages` defaults to 1, sleep 1 s between polls, until `max_messages` or `maxIdleTime`. [V `framework-message-queue/CallbackInvoker.php`]

### Limits of the `db` driver that matter here

- A failed message is pushed back **immediately**, at most 3 trials, then status 6 (error). No back-off, no dead-letter queue beyond that status row. [V `module-mysql-mq/Model/Driver/Queue.php` (`maxNumberOfTrials = 3`, `reject()`)]
- A message stuck "in progress" is retried after 1440 minutes; rows are purged after 7 days. [V `module-mysql-mq/etc/config.xml`, `Model/QueueManagement.php`, `etc/crontab.xml`]
- One message per `dequeue()`. Batching needs `BatchConsumer` plus a registered merger. `BatchConsumer` exists, but **no core consumer in 2.4.9 uses it** (the only `consumerInstance` in core is `MassConsumer`), and when started by the cron runner with `--max-messages` it handles one batch and exits. [V `framework-message-queue/BatchConsumer.php`, `MergerFactory.php`, `module-webapi-async/etc/queue_consumer.xml:11`]
- Adobe: "The MySQL adapter is not scalable", and running several consumers on a MySQL queue is not recommended. [V https://developer.adobe.com/commerce/php/development/components/message-queues/ and the manage-message-queues page above]

### Comparison

| | Outbox table + cron-started worker | Magento queue on `db` | RabbitMQ |
|---|---|---|---|
| Extra infrastructure | none | none | a broker to run, monitor, upgrade |
| Message visible only after the data commits | yes, same DB transaction | yes, same DB transaction | **no** — a consumer can call Next.js before the save commits, and Next.js then re-caches old data |
| De-duplication | at write time (primary key on tag) | none; one row set per publish | none |
| Batch window and collapse | own code, exact | `BatchConsumer` + merger, untested path in core | same as `db` |
| Retry with back-off, per target | yes | no (3 immediate retries) | needs delayed-exchange set-up |
| Several targets with independent state | natural | one queue per target or custom handling | same |
| Latency | 2–5 s with a looping worker | ≈1 s once a consumer is alive; up to 60 s after idle | ≈ real time |
| Already used by the team | yes — `Shubo_Ga4` and `Shubo_MetaPixel` both use "outbox table sent by cron" [V `S/app/code/Shubo/Ga4/README.md`, `MetaPixel/README.md`] | core only | no |

**Recommendation [I]: outbox table drained by a cron-started worker.** It gives write-time de-duplication, a real back-off and bounded storage, with no broker. If the team prefers core plumbing, the `db` queue works; pin `connection="db"` in all three queue files so a later RabbitMQ install for other reasons does not silently move this topic to a transport that loses the commit ordering.

RabbitMQ remains optional for the rest of Magento: every core async feature runs on `db` by default. [V as above]

## 1.4 Bridge module design (`Shubo_NextCache`) [I unless marked]

### Hooks

| Hook | Type | Purpose |
|---|---|---|
| `clean_cache_by_tags` | observer, global `etc/events.xml` | Resolve tags **now** with `Tag\Resolver::getTags($object)` (the context is emptied right after dispatch [V §1.1]) and add them to the buffer. |
| `adminhtml_cache_flush_system`, `adminhtml_cache_flush_all` | observers, global | Add the flush-all marker. |
| `Magento\PageCache\Model\Cache\Type::clean` | `after` plugin | Add the flush-all marker **only when** `$mode === CLEANING_MODE_ALL`. Used instead of `adminhtml_cache_refresh_type`, which also fires for tag cleans [V §1.1]. |
| `catalog_category_save_after`, `catalog_category_delete_after`, `category_move` | observers | Add derived tag `nav:<store>`. Category tags alone are too noisy for this: stock changes also emit `cat_c_<id>` [V §1.1]. |
| `shutdown` | `register_shutdown_function`, registered on first buffered tag | Final flush of the buffer. |

Not hooked: `clean_media_cache_after`, `clean_catalog_images_cache_after`, theme events, `clean_cache_after_reindex`, `catalogrule_after_apply` (the last two never fire [V §1.1]).

### Buffer and write

- One shared `Buffer` object per process: a set of tags plus a flush-all flag.
- **Web requests:** hold tags until shutdown, then write once. By then the transaction has committed or rolled back. A rollback costs one needless revalidation, never a missed one.
- **CLI, cron, consumers:** write through on every dispatch. Bulk code already dispatches once per indexer batch [V §1.1], and a long-lived consumer may idle for hours after its last dispatch.
- Write = one multi-row `INSERT … ON DUPLICATE KEY UPDATE` on the default connection, tags sorted first so two writers take row locks in the same order. Inside an open transaction the rows become visible at commit, which is the wanted ordering.
- Filter before writing: keep only tags matching the configured allow-pattern (default: `cat_p`, `cat_c`, `cat_c_p`, `cms_p`, `cms_b`, `gql_store_config`, `gql_currency`, `gql_country`, `store`, `website`, `store_group`, each bare or with a suffix). `BLOCK_HTML` and similar never leave Magento.
- The observer must never throw: catch, log, continue. A broken bridge must not block an admin save.

### Tables

```
shubo_nextcache_pending          -- written by requests
  tag            varchar(128)  PK
  immediate      tinyint       -- 1 = storefront should expire at once (CMS)
  first_seen_at  datetime(3)
  last_seen_at   datetime(3)

shubo_nextcache_target_tag       -- owned by the worker; one set per target
  target_code    varchar(32)   PK part 1
  tag            varchar(128)  PK part 2
  immediate      tinyint
  queued_at      datetime(3)

shubo_nextcache_target_state
  target_code    varchar(32)   PK
  fail_count     int
  next_attempt_at datetime
  last_success_at datetime
  last_flush_all_at datetime
  last_error     varchar(255)
  suspended      tinyint
```

The flush-all marker is the reserved tag `*`.

### Configuration (`etc/adminhtml/system.xml`, section `shubo_nextcache`)

| Path | Type | Default |
|---|---|---|
| `shubo_nextcache/general/enabled` | yes/no | 0 |
| `shubo_nextcache/general/targets` | dynamic rows (code, URL, enabled), JSON via `ArraySerialized` backend | — |
| `shubo_nextcache/general/secret` | `obscure` field, backend `Magento\Config\Model\Config\Backend\Encrypted` | — |
| `shubo_nextcache/general/secret_previous` | same; accepted by the storefront during rotation | — |
| `shubo_nextcache/general/extra_header` | `obscure`, encrypted; optional `Name: value` per target (for preview protection bypass) | — |
| `shubo_nextcache/batch/window_ms` | int | 2000 |
| `shubo_nextcache/batch/max_tags` | int | 100 |
| `shubo_nextcache/batch/flush_all_min_interval` | seconds | 300 |
| `shubo_nextcache/http/timeout` | seconds | 5 |
| `shubo_nextcache/retry/give_up_after` | hours | 24 |
| `shubo_nextcache/general/tag_pattern` | regex | see above |

URLs and secrets differ per environment: set them with `config:set --lock-env`, never in `config.php`.

### File layout

```
app/code/Shubo/NextCache/
  registration.php, composer.json, README.md
  etc/module.xml               (sequence: Magento_PageCache, Magento_CacheInvalidate, Magento_Catalog, Magento_Cms)
  etc/events.xml               clean_cache_by_tags, flush events, category events
  etc/di.xml                   plugin on PageCache\Model\Cache\Type, logger virtual type, CLI command
  etc/db_schema.xml, db_schema_whitelist.json
  etc/crontab.xml, cron_groups.xml   group shubo_nextcache, job every minute, separate process
  etc/config.xml, etc/adminhtml/system.xml, etc/acl.xml
  Observer/CollectTags.php, CollectFlushAll.php, CollectNavigation.php
  Plugin/PageCacheTypeClean.php
  Model/Buffer.php             per-process set, shutdown flush
  Model/TagFilter.php
  Model/ResourceModel/Pending.php, TargetTag.php, TargetState.php
  Model/Worker.php             fan-out, batching, collapse, back-off
  Model/TagEnricher.php        cat_p_<id> → sku:<sku>
  Model/Signer.php, Model/Sender.php (curl), Model/Config.php
  Cron/Drain.php               runs Worker for ≤ 50 s
  Console/Command/DrainCommand.php   shubo:nextcache:drain [--max-runtime] (cron, or a systemd unit)
  Console/Command/SendCommand.php    shubo:nextcache:send <tag…> | --all   (manual and tests)
  Console/Command/StatusCommand.php
  Test/Unit/…
```

## 1.5 Worker design [I]

**Loop.** The cron job starts the worker every minute; the worker loops for at most 50 s, one tick every 2 s, under a `LockManagerInterface` lock so only one runs. A systemd unit running the same command without a time limit is optional.

**Each tick:**

1. **Fan out.** Take pending rows with `first_seen_at <= now − window`. Copy them into every enabled, non-suspended target's set (`INSERT IGNORE`), then delete them from pending. The window (2 s default) lets one admin save's several dispatches land in one batch.
2. **Enrich.** For `cat_p_<id>` tags, one query on `catalog_product_entity` adds `sku:<sku>`. `gql_store_config_<id>` adds `config:<store code>`. A deleted product has no row, so the storefront should tag by `cat_p_<id>` too and treat `sku:` as a convenience.
3. **For each target that is due** (`next_attempt_at <= now`):
   - Load its set. If it holds `*`: send `mode: "all"`, at most once per `flush_all_min_interval`; otherwise leave `*` queued until the interval has passed. A flush-all removes every other tag from the set.
   - **Collapse.** Per family, more than `max_tags` entries become the bare tag: `cat_p_*` and `sku:*` → `cat_p`; `cat_c_*` and `cat_c_p_*` → `cat_c`; `cms_p_*` → `cms_p`; `cms_b_*` → `cms_b`. The request never carries more than about `max_tags` tags, which keeps it under the storefront host's per-second invalidation limit (PLAN §3.8).
   - **Re-purge Varnish first** for the same tags with core's `PurgeCache::sendPurgeRequest()`. Core purges Varnish at event time, which for model saves is before commit [V §1.1]; a request in that gap can re-cache old data in Varnish, and Next.js would then fetch it. A second purge after commit closes the gap.
   - Sign and POST (§1.6).
   - **2xx:** delete exactly the rows that were sent; reset `fail_count`.
   - **Anything else:** keep the rows; `fail_count += 1`; `next_attempt_at = now + min(10 s × 3^(n−1), 30 min)` plus jitter. `401`/`403` (bad secret) also logs at error level at once.
4. **Give up.** When a target has failed for longer than `give_up_after`, replace its set with the single tag `*` and mark it `suspended`. Storage stays bounded, and a recovered target gets one clean flush. Suspended targets are retried hourly; an admin button and `shubo:nextcache:status` show them. This is the dead-letter state.

Because retries re-send the target's current *set*, a long outage does not build a queue of batches: tags merge, and past `max_tags` they collapse.

**Preview deployments** are extra targets with the same rules. A dead preview URL is suspended after the give-up period and costs one failed request an hour until removed.

## 1.6 Request format [I]

```
POST <target url>            e.g. https://www.example.ge/api/revalidate
Content-Type: application/json
User-Agent: Shubo-NextCache/1
X-Shubo-Delivery: 5f0c9c1e-7c1a-4f0e-9a55-0d6d1d3b8a11     unique per attempt set; same value on retries of the same body
X-Shubo-Timestamp: 1795083302                               unix seconds
X-Shubo-Signature: v1=<hex HMAC-SHA256(secret, timestamp + "." + raw body)>
```

```json
{
  "version": 1,
  "id": "5f0c9c1e-7c1a-4f0e-9a55-0d6d1d3b8a11",
  "sent_at": "2026-11-19T10:15:02Z",
  "mode": "tags",
  "tags": ["cat_p_123", "sku:SH-123", "cat_c_p_12", "cat_c_12", "cms_b_7", "cms_b_footer_links"],
  "immediate": ["cms_b_7", "cms_b_footer_links"],
  "collapsed": { "cat_p": 240 },
  "oldest_change_at": "2026-11-19T10:14:58Z",
  "attempt": 1
}
```

`mode: "all"` carries empty `tags`; the storefront then revalidates its root tag.

Storefront checks, in order:

1. `|now − X-Shubo-Timestamp| <= 300 s`, else 401.
2. Recompute the HMAC over the **raw** body with the current and the previous secret; compare in constant time; else 401.
3. Replay: `SET NX` the delivery id in the hosted Redis with a 10-minute expiry; a repeat returns 200 without work. Revalidation is idempotent, so this only saves cache churn.
4. `immediate` tags expire at once; the rest use stale-while-revalidate (PLAN §3.4).
5. Answer 2xx only after the revalidation calls were issued.

Rotation: put the new secret in the storefront as "current" and the old as "previous", then change Magento.

---

# Part 2 — Extra GraphQL

All four additions live in one module, `Shubo_HeadlessGraphQl` (layout in §5). SDL is design [I]; the facts it relies on are marked.

## 2.1 `storefrontUrls`

### The table

`url_rewrite`: `url_rewrite_id` (PK), `entity_type` varchar(32), `entity_id`, `request_path`, `target_path`, `redirect_type` (0 = rewrite, else 301/302), `store_id`, `description`, `is_autogenerated`, `metadata`. Unique on (`request_path`, `store_id`); index on (`store_id`, `entity_id`). [V `module-url-rewrite/etc/db_schema.xml`]

Entity types: `product`, `category`, `cms-page`, `custom`. [V `module-url-rewrite/Controller/Adminhtml/Url/Rewrite.php:27-30`, `module-cms-url-rewrite/Model/CmsPageUrlRewriteGenerator.php:16`]

Product URLs that include a category path are listed in `catalog_url_rewrite_product_category` (`url_rewrite_id`, `category_id`, `product_id`). They are only generated when `catalog/seo/generate_category_product_rewrites` is on; the 2.4.9 default is 0. [V `module-catalog-url-rewrite/etc/db_schema.xml`, `etc/config.xml:12`]

### SDL

```graphql
type Query {
    storefrontUrls(
        type: StorefrontUrlTypeEnum @doc(description: "Omit for all types.")
        after_id: Int = 0 @doc(description: "Keyset cursor: return rows with id greater than this.")
        page_size: Int = 500 @doc(description: "1 to 1000.")
    ): StorefrontUrls!
        @resolver(class: "Shubo\\HeadlessGraphQl\\Model\\Resolver\\StorefrontUrls")
        @cache(cacheable: false)
}

enum StorefrontUrlTypeEnum { PRODUCT CATEGORY CMS_PAGE }

type StorefrontUrls {
    items: [StorefrontUrl!]!
    last_id: Int @doc(description: "Pass as after_id for the next page. Null when items is empty.")
    has_more: Boolean!
}

type StorefrontUrl {
    id: Int!
    type: StorefrontUrlTypeEnum!
    relative_url: String!
    entity_id: Int!
    entity_uid: ID!
    updated_at: String @doc(description: "Entity update time, UTC, for sitemap lastmod.")
    is_home: Boolean!
}
```

### Resolver approach

- Plain SQL through `ResourceConnection`; no collections, no entity loads.
- `WHERE u.store_id = :contextStore AND u.redirect_type = 0 AND u.entity_type IN (…) AND u.url_rewrite_id > :after ORDER BY u.url_rewrite_id LIMIT :n + 1`. The extra row sets `has_more`.
- Category-path duplicates out: `LEFT JOIN catalog_url_rewrite_product_category r ON r.url_rewrite_id = u.url_rewrite_id … WHERE r.url_rewrite_id IS NULL`. Also keep `generate_category_product_rewrites = 0`.
- Only live entities:
  - product: inner join the store's category-product index table (`TableMaintainer::getMainTable($storeId)`) on the store root category with visibility 2 or 4 — that table holds only enabled, visible, in-website products [I; table used in V `module-catalog/Model/Indexer/Category/Product/Action/Rows.php`];
  - category: `is_active` with store fallback, path under the store's root;
  - CMS page: `cms_page.is_active = 1` and a `cms_page_store` row for store 0 or the current store.
- `is_home`: `request_path` equals the identifier in `web/default/cms_home_page`. The storefront serves that page at `/` and skips it in the sitemap. Exclude `web/default/cms_no_route`.
- `updated_at`: join `catalog_product_entity.updated_at`, `catalog_category_entity.updated_at`, `cms_page.update_time`.
- `entity_uid`: `Magento\Framework\GraphQl\Query\Uid::encode()`, the same encoder `route` uses. [V `module-url-rewrite-graph-ql/Model/Resolver/AbstractEntityUrl.php`]
- Reject `page_size` outside 1–1000 with `GraphQlInputException`.
- Not cached by Varnish: it is called by the build and by sitemap routes, which cache on the Next.js side.

## 2.2 `orderByCartId`

### Facts

- `placeOrder` returns `order { order_number }` (deprecated) and `orderV2: CustomerOrder`, built by `Magento\SalesGraphQl\Model\Formatter\Order::format()`; business failures come back in `errors[] { message code }`. [V `module-quote-graph-ql/Model/Resolver/PlaceOrder.php`, `etc/schema.graphqls:264-281`, `module-sales-graph-ql/Model/Formatter/Order.php`]
- Core cart authorisation (`GetCartForUser`): masked id → quote id; the quote must be **active**; a guest quote is open to a guest caller; otherwise the quote's customer id must equal the caller's. [V `module-quote-graph-ql/Model/Cart/GetCartForUser.php`]
- After placement the quote is inactive, so `cart(cart_id)` fails with "The cart isn't active". `CartRepositoryInterface::get()` still loads it; only `getActive()` refuses. [V same file; `module-quote/Model/QuoteRepository.php:155-196`]
- `sales_order.quote_id` exists and is indexed (`SALES_ORDER_QUOTE_ID`). [V `module-sales/etc/db_schema.xml:162,285`]
- `guestOrder(input: {number, email, lastname})` matches the billing last name and e-mail and refuses orders that belong to a customer. `guestOrderByToken(input: {token})` takes `CustomerOrder.token`, which is `encrypt(number|email|lastname)`. Both are `@cache(cacheable: false)`. [V `module-sales-graph-ql/Model/Resolver/GuestOrder.php`, `Model/Order/Token.php`, `Model/Resolver/Token.php`, `etc/schema.graphqls:6-7,79`]
- Order placement is serialised per cart inside `QuoteManagement` (lock manager and cart mutex). [V `module-quote/Model/QuoteManagement.php:27,241-242`]

### SDL

```graphql
type Query {
    orderByCartId(cart_id: String!): OrderByCartIdOutput!
        @resolver(class: "Shubo\\HeadlessGraphQl\\Model\\Resolver\\OrderByCartId")
        @cache(cacheable: false)
}

type OrderByCartIdOutput {
    status: OrderByCartIdStatusEnum!
    order: CustomerOrder @doc(description: "Same shape as placeOrder.orderV2. Null unless status is PLACED.")
}

enum OrderByCartIdStatusEnum {
    PLACED
    NOT_PLACED   @doc(description: "The cart exists and has no order.")
}
```

### Resolver approach and authorisation

1. `MaskedQuoteIdToQuoteIdInterface::execute($cartId)`; unknown id → `GraphQlNoSuchEntityException` with the same message core uses, so the response does not reveal more than `cart` does.
2. Load with `CartRepositoryInterface::get()` (no active check). Quote store must be the request's store.
3. Authorise with the same rule as core: guest quote → allowed for any caller that knows the masked id; customer quote → `context->getUserId()` must equal `quote.customer_id`, else `GraphQlAuthorizationException`.
4. Look up the newest `sales_order` with that `quote_id` through `OrderRepositoryInterface` + search criteria.
5. Guest hardening: return `PLACED` only when the order is younger than a configured age (default 24 h); older → no-such-entity. The 32-character masked id is the only secret a guest holds, and before placement it already exposes the cart's e-mail and addresses through `cart`, so this adds no new exposure; the age limit stops an old leaked id from being an order viewer forever.
6. Format with `Formatter\Order::format()`. The guest then keeps `order.token` for `guestOrderByToken`.

The storefront calls this by POST after a `placeOrder` timeout, and never retries `placeOrder` itself (PLAN §3.5).

## 2.3 Newsletter

### What core has

- `subscribeEmailToNewsletter(email): { status }` with `SubscriptionStatusesEnum` (`NOT_ACTIVE`, `SUBSCRIBED`, `UNSUBSCRIBED`, `UNCONFIRMED`), and `StoreConfig.newsletter_enabled`. Nothing else. [V `module-newsletter-graph-ql/etc/schema.graphqls`]
- A logged-in customer changes their own subscription with `is_subscribed` on the customer update input. [V `module-customer-graph-ql/etc/schema.graphqls:95-151`]
- Confirmation is needed only when `newsletter/subscription/confirm` = 1 (default 0). [V `module-newsletter/etc/config.xml`]
- The e-mail links are `newsletter/subscriber/confirm/id/<id>/code/<code>/` and `newsletter/subscriber/unsubscribe/id/<id>/code/<code>/`, built on the store's link URL. [V `module-newsletter/Helper/Data.php`]
- The Luma controllers call `Subscriber::confirm($code)` and `setCheckCode($code)->unsubscribe()`; both compare the code with `==`. [V `module-newsletter/Controller/Subscriber/Confirm.php`, `Unsubscribe.php`, `Model/Subscriber.php:444-478`]

Missing: confirm by code, unsubscribe by code.

### SDL

```graphql
type Mutation {
    confirmNewsletterSubscription(input: NewsletterCodeInput!): NewsletterSubscriptionOutput!
        @resolver(class: "Shubo\\HeadlessGraphQl\\Model\\Resolver\\ConfirmNewsletterSubscription")
    unsubscribeNewsletterByCode(input: NewsletterCodeInput!): NewsletterSubscriptionOutput!
        @resolver(class: "Shubo\\HeadlessGraphQl\\Model\\Resolver\\UnsubscribeNewsletterByCode")
}

input NewsletterCodeInput {
    id: Int!      @doc(description: "Subscriber id from the e-mail link.")
    code: String! @doc(description: "Confirmation code from the e-mail link.")
}

type NewsletterSubscriptionOutput {
    status: SubscriptionStatusesEnum!
}
```

Resolver approach: load `Subscriber` by id; require the subscriber's store to be in the request's website; compare with `hash_equals()` before calling the model (the model's own check is a loose `==`); then `confirm($code)` or `setCheckCode($code)->unsubscribe()`. One generic `GraphQlInputException` for a wrong id or code. No reCAPTCHA: the 32-character code is the proof.

## 2.4 `route`

### What it does

`route(url: String!): RoutableInterface` with `relative_url`, `redirect_code: Int!`, `type: UrlRewriteEntityTypeEnum` (`PRODUCT`, `CATEGORY`, `CMS_PAGE`). `urlResolver` is deprecated. [V `module-url-rewrite-graph-ql/etc/schema.graphqls`, `module-catalog-url-rewrite-graph-ql/etc/schema.graphqls`, `module-cms-url-rewrite-graph-ql/etc/schema.graphqls`]

Resolution order in `AbstractEntityUrl::resolve()`: [V `module-url-rewrite-graph-ql/Model/Resolver/AbstractEntityUrl.php`]

1. Strip the leading `/`; `/` alone maps to the CMS home page identifier.
2. Look up `request_path` + store. If not found, look up `target_path` + store — so `catalog/product/view/id/5` also resolves.
3. Follow the chain of rewrites to the final one.
4. `redirect_code` = the first rewrite's `redirect_type` (0, 301 or 302). For a redirect, `relative_url` is the **final target path**; otherwise it is the request path. The query string is re-appended.
5. `type` is the final entity's type.

Then `Route::resolve()` **always loads the entity**, whatever fields were asked for: [V `module-url-rewrite-graph-ql/Model/Resolver/Route.php` and the three data providers]

| Type | Cost that cannot be avoided |
|---|---|
| PRODUCT | `ProductRepository::getById()` — a full product load. Disabled product → the whole `route` is null. |
| CATEGORY | A category tree collection limited to the requested fields. |
| CMS_PAGE | Page load **and the content rendered through the widget filter**, even if `content` is not requested. |

### Fields to request

```graphql
query Route($url: String!) {
  route(url: $url) {
    __typename
    type
    relative_url
    redirect_code
    ... on ProductInterface { uid sku url_key }
    ... on CategoryTree     { uid url_key url_path }
    ... on CmsPage          { identifier url_key }
  }
}
```

`CmsPage` has no `id` or `uid` field; `identifier` is its key. [V `module-cms-graph-ql/etc/schema.graphqls`] Adding more fields costs little for products (the product is already loaded) but each extra field with its own resolver (prices, stock, media) adds work, so keep the proxy query to the list above. [I]

### Redirects and not-found

| Case | Response |
|---|---|
| Normal URL | `redirect_code: 0`, `relative_url` = requested path |
| 301/302 rewrite | `redirect_code: 301` or `302`, `relative_url` = target path, `type` and fragments = the target entity |
| Unknown URL | HTTP 200, `{"data":{"route":null}}`, **no cache tags → no-cache headers** [V `module-graph-ql-cache/Model/CacheableQuery.php`, `Controller/Plugin/GraphQl.php`] |
| Redirect whose target entity is disabled or missing | `route: null` — the redirect is lost [V `Route.php` catch of `NoSuchEntityException`] |

Varnish stores the uncacheable null answer as hit-for-pass for 120 s, so repeated unknown URLs all reach PHP. The proxy's own 60-second negative cache (PLAN §3.3) is what protects Magento here. [V `module-page-cache/etc/varnish7.vcl:189-198`; I]

### Known problems

> **Measured in task P0-7 (2026-11-20, local 2.4.9):** the two-rewrite loop reproduces (no answer; a PHP worker spins until `max_execution_time`). The non-entity custom rewrite does **not** give a 500: `findUrlFromTargetPath()` finds the custom row itself. Details in spec 02, section 6.

- **Custom rewrite to a path with no entity:** `findUrlFromTargetPath()` can return null and the next line calls `->getEntityId()` on it → PHP error → HTTP 500. [V `AbstractEntityUrl.php`, the `if (!$entityId)` block; behaviour inferred from the code, not run]
- **Two custom rewrites pointing at each other (A→B, B→A):** `findFinalUrl()` only stops when the next rewrite has the same target, so a two-step cycle loops until timeout. The one-step case (A→A) is handled. Related report: https://github.com/magento/magento2/issues/39707. [V code; I for the runtime effect]
- `type` for a `custom` rewrite would be `CUSTOM`, which is not in the enum. [V `sanitizeType()` and the enum definitions; I]
- Older reports that no longer apply to this code: missing cache tags on `route` (issue 34908 — the identity classes now read `entity_id` / `page_id`), and a home page value containing `|` (issue 33615 — `HomePageUrlLocator` now splits on it). [V `CatalogUrlResolverIdentity.php`, `CmsUrlResolverIdentity.php`, `HomePageUrlLocator.php`]

Mitigation [I]: a small `before` plugin or a replacement of `findFinalUrl` with a hop limit in `Shubo_HeadlessGraphQl`, plus an admin rule: custom rewrites must target an entity path. The proxy treats HTTP 500 from `route` as 404 with a short negative cache and an alert.

## 2.5 GraphQL HTTP caching rules

- **Only GET is cacheable.** Tags are collected only when the request is a GET; on POST every `@cache` field marks the response uncacheable. [V `module-graph-ql-cache/Model/CacheableQueryHandler.php`]
- Mutations are refused on GET. [V `module-graph-ql/Controller/HttpRequestValidator/HttpVerbValidator.php`]
- A response is cacheable when at least one resolved field has a cache identity that produced tags **and** no resolved field is `@cache(cacheable: false)`. Then: `Cache-Control: public` with TTL `system/full_page_cache/ttl` (default 86400) and `X-Magento-Tags`. Otherwise no-cache headers. [V `Model/CacheableQuery.php`, `Controller/Plugin/GraphQl.php`, `module-page-cache/etc/config.xml`]
- Cacheable fields: `products`, `categories`, `categoryList`, `category`, `cmsPage`, `cmsBlocks`, `route`, `urlResolver`, `storeConfig`, `availableStores`, `currency`, `countries`, `country`, `customAttributeMetadata(V2)`, `attributesForm`, `attributesList`. Explicitly uncacheable: `cart`, `customerCart`, `customer`, `customerOrders`, `Customer.orders`, `guestOrder`, `guestOrderByToken` and others. [V `@cache` directives in `V/module-*/etc/schema.graphqls`; https://developer.adobe.com/commerce/webapi/graphql/usage/caching/]
- One uncacheable field makes the whole document uncacheable. Keep price and stock in separate documents. [V `CacheableQueryHandler::setCacheValidity`]
- **Everything above is skipped when the `full_page` cache type is disabled:** the plugin returns early with no-cache headers and no `X-Magento-Cache-Id`. [V `Controller/Plugin/GraphQl.php`, first `if`]
- A POST whose **body contains the substring `mutation` anywhere** (a variable value, a field name) is treated as a mutation: no-cache, no cache id. [V same `if`: `str_contains($this->request->getContent(), 'mutation')`]

**`X-Magento-Cache-Id`:** `sha256(strtoupper(values joined by "|") + "|" + salt)`, values sorted by factor name. Factors: `currency`, `store` (store code), `customergroup`, `customertaxrate`, `isloggedin`. Salt: `cache/graphql/id_salt` in `env.php`, generated on first use. Returned on query responses. [V `module-graph-ql-cache/Model/CacheId/CacheIdCalculator.php`, `module-store-graph-ql/etc/graphql/di.xml:39-42`, `module-customer-graph-ql/etc/graphql/di.xml:87-91` and the provider classes]

**Varnish (shipped VCL):** [V `module-page-cache/etc/varnish7.vcl:106-146,201-204`]

- `/graphql` with `Authorization: Bearer` and no `X-Magento-Cache-Id` → pass.
- Hash includes `X-Magento-Cache-Id` (plus the literal "Authorized" when a bearer token is present), `Store` and `Content-Currency`.
- If the id sent differs from the id Magento returns, the response is not stored.
- Grace 3 days; a healthy backend serves stale for `grace_period` (300 s default) only.

`Store` selects the store view by code; `Content-Currency` selects the currency. [V `module-store-graph-ql/etc/graphql/di.xml:12`, `module-directory-graph-ql/etc/graphql/di.xml:12`] With one store and GEL only, send neither on cached GETs, or send them identically every time, so they do not split the cache. [I]

**HTTP status codes in 2.4.9** — not always 200: 401 for authentication errors, 403 for authorisation errors, 400 for syntax errors, 500 for schema errors, 200 for input errors and for ordinary `errors[]`. [V `module-graph-ql/Controller/GraphQl.php` `handleGraphQlException()`, `getHttpResponseCode()`; `framework/GraphQl/Exception/ExceptionFormatter.php:23`]

---

# Part 3 — Running headless

## 3.1 Base URLs

### How Magento picks a base URL

`Store::getBaseUrl($type)` reads a different setting per type: [V `module-store/Model/Store.php` `getBaseUrl()`]

| Type | Setting | Used for |
|---|---|---|
| `URL_TYPE_WEB` | `web/(un)secure/base_url` | Static and media fallbacks, the redirect-to-base check, the admin host when no custom admin URL |
| `URL_TYPE_LINK` (the default) and `DIRECT_LINK` | `web/(un)secure/base_link_url` (+ `index.php` if `web/seo/use_rewrites` is off, + store code if `web/url/use_store` is on) | Every `getUrl()`, every link in e-mails, the sitemap |
| `URL_TYPE_STATIC` | `base_static_url`, else `base_url` + `static/` | Static files |
| `URL_TYPE_MEDIA` | `base_media_url`, else `base_url` + `media/` | Media |

`base_link_url` is a first-class admin field that accepts a full URL. [V `module-backend/etc/adminhtml/system.xml:551-578`]

### What each consumer uses

| Consumer | URL type | Source |
|---|---|---|
| Transactional e-mail links (`this.getUrl($store, …)`, `{{store url=…}}`) | link | [V templates listed in §3.2; `Store::getBaseUrl` default] |
| `getUrl()` in modules; `Shubo_Flitt` callback URL; `Shubo_Qshpr` webhook URL | link | [V `S/app/code/Shubo/Flitt/Model/Callback/CallbackUrl.php:81`, `Qshpr/Model/Status/WebhookRegistrar.php:75`] |
| Newsletter confirm and unsubscribe links | link (frontend URL builder) | [V `module-newsletter/Helper/Data.php`] |
| Shipment tracking link | link (`_direct`) | [V `module-shipping/Helper/Data.php:75-86`] |
| Product images in GraphQL | media | [V `module-catalog/Model/Product/Media/Config.php:76-80`] |
| `storeConfig { base_url base_link_url base_media_url secure_* }` | each its own setting | [V `module-store-graph-ql/Model/Resolver/Store/StoreConfigDataProvider.php:135-141`] |
| Magento sitemap | link; generation is off by default (`sitemap/generate/enabled` = 0) | [V `module-sitemap/Model/Sitemap.php:720-738`, `etc/config.xml:33`] |
| `Shubo_MetaPixel` `event_source_url` | link | [V `S/app/code/Shubo/MetaPixel/Model/Event/ServerEvent.php:51`] |
| `Shubo_MetaPixel` feed file URL | media | [V `S/app/code/Shubo/MetaPixel/Model/Feed/FeedFile.php:65`] |

### Does Magento redirect requests on the "wrong" host?

- The redirect-to-base plugin is registered **only for the frontend area**. `/graphql` and REST are never redirected. [V `module-store/etc/frontend/di.xml:10`]
- It compares the request host with **`base_url`** (web type), not with the link URL, and skips POST requests. Code: 302 unless `web/url/redirect_to_base` is `301`; default setting is 1 (on, 302). [V `module-store/App/FrontController/Plugin/RequestPreprocessor.php`, `Model/BaseUrlChecker.php`, `etc/config.xml:69`]
- Admin: with `admin/url/use_custom` = 1 the admin front name is recognised only on the host of `admin/url/custom`; otherwise only on the default scope's `base_url` host. [V `module-backend/App/Area/FrontNameResolver.php` `isHostBackend()`]

### If `base_url` itself were set to the storefront domain (what PLAN §4 literally says) [I from the code above]

- Image URLs in GraphQL would point at `https://www…/media/…`, which Next.js would have to proxy.
- Static URLs (e-mail logo, admin assets) would point at the storefront too.
- Any GET to a frontend-area route on `api.` — including a browser following a Luma link — would be redirected to the storefront.
- The admin would need the custom admin URL just to be reachable.

### Recommended set [I]

Default scope:

| Path | Value |
|---|---|
| `web/unsecure/base_url`, `web/secure/base_url` | `https://api.example.ge/` |
| `web/secure/use_in_frontend`, `web/secure/use_in_adminhtml` | 1 |
| `web/seo/use_rewrites` | 1 |
| `web/url/use_store` | 0 |
| `web/url/redirect_to_base` | 1 (unchanged) |
| `admin/url/use_custom` / `admin/url/custom` | 1 / `https://admin.example.ge/` |
| `admin/url/use_custom_path` / `custom_path` | 1 / a non-default path |
| `sitemap/generate/enabled` | 0 (already the default) |
| `graphql/session/disable` | 1 — no PHP session for GraphQL calls [V field exists: `module-graph-ql/etc/adminhtml/system.xml:54-58`, default 0 in `etc/config.xml`] |

Store-view scope (the Georgian store):

| Path | Value |
|---|---|
| `web/unsecure/base_link_url`, `web/secure/base_link_url` | `https://www.example.ge/` |
| `web/unsecure/base_media_url`, `web/secure/base_media_url` | `https://api.example.ge/media/` (or a CDN host) |
| `web/*/base_static_url` | empty (derived from `base_url`) |

Set them with `bin/magento config:set --lock-env` so each environment carries its own hosts.

Effects of this set:

- E-mail links, the Flitt callback URL and the Quickshipper webhook URL carry the storefront domain. PLAN §3.7's "callbacks arrive at the storefront and are rewritten through" stays true. Both callbacks are POSTs, which the redirect check skips anyway. [V above]
- Images and static files load from `api.`; those two prefixes must be public in nginx (§3.4).
- **This refines PLAN §4**, which says the store base URL is set to the storefront domain. Only the *link* URL should be.

## 3.2 E-mail links

### Links core templates contain

| E-mail | Link path (on the link URL) | Query | Source |
|---|---|---|---|
| Account confirmation | `customer/account/confirm/` | `id`, `key`, `back_url`, `email` | `V/module-customer/view/frontend/email/account_new_confirmation.html` |
| Welcome (`account_new`, `account_new_confirmed`) | `customer/account/`; reset link `customer/account/createPassword/` | reset: `id`, `token` (no e-mail) | `…/account_new.html:10-35` |
| Password reset, set password | `customer/account/createPassword/` | `id`, `token`, `email` | `…/password_reset_confirmation.html`, `password_new.html` |
| Order, invoice, shipment, credit memo (registered) | `customer/account/` | — | `V/module-sales/view/frontend/email/order_new.html:38`, `shipment_new.html:38` |
| Same, guest versions | no link, only `mailto:` | — | `…/order_new_guest.html`, `shipment_new_guest.html` |
| Shipment tracking rows | `shipping/tracking/popup` | `hash` = encoded `ship_id|order_id|track_id : id : protect_code` | `V/module-sales/view/frontend/templates/email/shipment/track.phtml:28`, `V/module-shipping/Helper/Data.php:75-104` |
| Newsletter confirmation | `newsletter/subscriber/confirm/id/<id>/code/<code>/` | — | `V/module-newsletter/view/frontend/email/subscr_confirm.html`, `Helper/Data.php` |
| Guest order cancellation | `sales/guest/view` | confirmation details | `V/module-order-cancellation/Model/Email/ConfirmationKeySender.php:32,70` |
| Header logo | store home (`{{store url=""}}`) | — | `V/module-email/view/frontend/email/header.html:38` |

### Matching GraphQL

`confirmEmail(input: {email, confirmation_key})`, `resetPassword(email, resetPasswordToken, newPassword)`, `requestPasswordResetEmail`, `resendConfirmationEmail`, `confirmCancelOrder`, `requestGuestOrderCancel` all exist in core. [V `module-customer-graph-ql/etc/schema.graphqls:32-44`, `module-order-cancellation-graph-ql/etc/schema.graphqls:14-16`]

### Recommendation [I]: keep the paths, mirror them on the storefront

Because the links are built from the link URL, they already land on the storefront. Add thin routes that redirect to the real pages:

| Incoming path | Storefront action |
|---|---|
| `/customer/account/confirm` | call `confirmEmail` with `email` and `key`, then go to sign-in |
| `/customer/account/createPassword` | show the new-password form; submit with `resetPassword` (`token`, `email`) |
| `/customer/account` and below | redirect to `/account` |
| `/newsletter/subscriber/confirm/id/…/code/…`, `/unsubscribe/…` | call the §2.3 mutations |
| `/sales/guest/view` | guest order page; with cancellation parameters call `confirmCancelOrder` |
| `/shipping/tracking/popup` | see below |

Two places need more than a redirect:

- **Welcome e-mail's reset link has no `email`**, and `resetPassword` needs one. Either ask for the e-mail on the form, or override only `account_new.html`. Asking is lighter.
- **Tracking link.** The hash can only be decoded with Magento's own logic. Keep the URL as core builds it and add one query, `shipmentTrackingByHash(hash)`, that the storefront page calls. It belongs in `Shubo_QshprGraphQl`, beside the tracking fields PLAN §3.7 already plans.

This is about seven thin routes and no template overrides. It replaces PLAN §4's "Email template overrides" row. Georgian wording comes from the translation CSV, which is separate from overriding templates.

## 3.3 Tokens, JWT, reCAPTCHA

### Customer token lifetime

- In 2.4.9 customer tokens are JWTs issued by `Magento\JwtUserToken\Model\Issuer`, which replaces the opaque-token issuer. [V `module-jwt-user-token/etc/di.xml:9`, `README.md`]
- Lifetime: **`webapi/jwtauth/customer_expiration`, in minutes, default 60** (admin: Stores → Configuration → Services → Magento Web API → JWT Authentication). A value ≤ 0 becomes 30. [V `module-jwt-user-token/etc/config.xml`, `etc/adminhtml/system.xml`, `Model/Config/ConfigReader.php`]
- `oauth/access_token_lifetime/customer` (hours, default 1) is read only by the old opaque-token code. **It does not change JWT lifetime.** [V `module-integration/etc/config.xml:24-27`, `Helper/Oauth/Data.php:123`; grep finds no other reader]
- Validation uses the token's own `exp` claim. [V `module-integration/Model/UserToken/ExpirationValidator.php`, `module-jwt-user-token/Model/Reader.php`]
- Algorithm: `webapi/jwtauth/jwt_alg` default `HS256`; key = the **last** `crypt/key` in `env.php`. Rotating the crypt key signs everyone out. [V `etc/config.xml`, `Model/SecretBasedJwksFactory.php`]
- No refresh token. `revokeCustomerToken` records "all tokens of this user issued before now are revoked" — it signs the customer out on every device. [V `module-jwt-user-token/Model/Revoker.php`, `module-customer-graph-ql/etc/schema.graphqls:28`]

Action: set `webapi/jwtauth/customer_expiration` to the wanted session length and give the sealed cookie the same age (PLAN §3.5). [I]

### reCAPTCHA on GraphQL

- A plugin on every resolver checks mutations only. It asks the config provider whether the mutation's resolver has a reCAPTCHA form configured; if so it validates the `X-ReCaptcha` request header. [V `module-re-captcha-webapi-graph-ql/Plugin/GraphQlValidator.php`]
- A form counts as protected only when a reCAPTCHA type is selected for it **and** keys are configured. [V `module-re-captcha-ui/Model/IsCaptchaEnabled.php:51-54`, `module-re-captcha-customer/Model/WebapiConfigProvider.php`]
- **Disabled reCAPTCHA = no check, no header needed.** Mutations work as they are. [V same]
- If it is ever enabled for a form, the storefront must fetch a token in the browser and forward it as `X-ReCaptcha` on that mutation; `recaptchaFormConfig(formType)` returns the site key. [V `module-re-captcha-webapi-graph-ql/etc/schema.graphqls`]

PLAN §3.5 verifies bots in the Server Action. Keep Magento's reCAPTCHA off so there is one check, not two. [I]

## 3.4 GraphQL security

### Limits in core

| Limit | Value | Where set |
|---|---|---|
| Query depth | 20 | `di.xml` argument [V `module-graph-ql/etc/di.xml:109-113`] |
| Query complexity | 1000 | same |
| **Aliases per query** | **10**, on by default | `graphql/validation/maximum_alias_allowed`, `alias_limit_enabled` [V `module-graph-ql/etc/config.xml`] |
| Query length | 1,048,576 characters, on by default | `graphql/validation/query_length_limit_allowed` [V same] |
| Page size cap | off unless `graphql/validation/input_limit_enabled` | [V `etc/adminhtml/system.xml:16-21`] |
| Introspection | allowed unless `graphql/disable_introspection` is true in **`env.php`** (deployment config, not admin) | [V `framework/GraphQl/Query/IntrospectionConfiguration.php`, `QueryComplexityLimiter.php:104-109`] |
| Order rate limiting | off; `sales/backpressure/*` (10 per customer, 50 per guest IP, 60 s) | [V `module-quote/etc/config.xml:15-21`] |

Notes:

- The alias limit is not in PLAN §4's list. A document that fetches more than ten aliased fields fails. Raise the limit in config, since `/graphql` is private. [I]
- Depth and complexity are DI arguments; change them in a module's `di.xml` if codegen documents need more. [V]
- Production: `bin/magento setup:config:set` cannot set the introspection flag; add `'graphql' => ['disable_introspection' => true]` to `env.php` in the deploy. Codegen then runs against a non-production instance. [I]
- If order rate limiting is enabled, the guest counter is per IP. Magento takes the client IP from the first address in `X-Forwarded-For` by default, so the storefront must forward the browser's IP or all guests share one counter. [V `magento2-base/app/etc/di.xml:2044-2049`, `framework/HTTP/PhpEnvironment/RemoteAddress.php`]

### nginx: shared secret on `/graphql`, public callbacks

All dynamic requests end at `/index.php` after `try_files`, so the check must look at the **original** URI (`$request_uri`), in the server's rewrite phase. [V `S/nginx.conf.sample:99-101,211-213`; I]

```nginx
# http {} context ------------------------------------------------------------

# Paths that stay public on the API host.
map $request_uri $sf_public {
    default                          0;
    ~^/media/                        1;   # images used by the storefront and e-mails
    ~^/static/                       1;   # e-mail logo, fonts
    ~^/flitt/callback(/|\?|$)        1;   # Flitt server callback (POST)
    ~^/qshpr/webhook(/|\?|$)         1;   # Quickshipper status webhook (POST)
    ~^/health_check\.php$            1;   # only if an outside probe needs it
}

# Secrets live in their own file, mode 0600, written by the deploy:
#   map "$sf_public:$http_x_storefront_secret" $sf_denied {
#       default                1;
#       ~^1:                   0;     # public path, any header
#       "0:<current secret>"   0;
#       "0:<previous secret>"  0;     # rotation window
#   }
include /etc/nginx/secrets/storefront-secret.map;

# Trust X-Forwarded-For only from the storefront; overwrite it on public paths.
map $sf_public $sf_xff {
    0 $http_x_forwarded_for;
    1 $remote_addr;
}

# server {} for api.example.ge ------------------------------------------------
server {
    listen 443 ssl;
    http2 on;
    server_name api.example.ge;

    if ($sf_denied) { return 403; }

    location / {
        proxy_pass         http://127.0.0.1:6081;        # Varnish
        proxy_set_header   Host               $host;
        proxy_set_header   X-Forwarded-Proto  https;
        proxy_set_header   X-Forwarded-For    $sf_xff;
        proxy_set_header   X-Storefront-Secret "";       # never forwarded upstream
        proxy_read_timeout 60s;
    }
}

# server {} for admin.example.ge: no shared secret; restrict by IP allow-list or VPN,
# proxy straight to the Magento backend (not through Varnish).
```

Points to keep:

- `map` comparison is not constant-time. Use a random secret of 32 bytes or more; add the Vercel egress IP allow-list as a second layer where it applies (PLAN §3.8). [I]
- The header is removed before Varnish, so it cannot split the cache or reach PHP logs. [I]
- Alternative for the callbacks: since they arrive at the storefront and are proxied (PLAN §3.7), the proxy can add the secret header itself, and the two callback lines can be dropped from the public map. Fewer public paths; one more thing the proxy must do. [I]
- Without a separate TLS nginx, put the `if ($sf_denied)` line in the single server block before `include nginx.conf.sample;`. [I]

## 3.5 Maintenance mode

Flag file: `var/.maintenance.flag`; exempt addresses in `var/.maintenance.ip` (comma-separated, ranges allowed), compared with the client IP (first `X-Forwarded-For` address). [V `framework/App/MaintenanceMode.php`, `framework/App/Bootstrap.php` `assertMaintenance()`]

`pub/index.php` → `Bootstrap::run()` → `assertMaintenance()` throws before the application launches → `Http::catchException()` → `ExceptionHandler::handle()`. [V `magento2-base/pub/index.php`, `framework/App/Bootstrap.php`, `framework/App/Http.php`, `framework/App/ExceptionHandler.php`]

| Mode | `/graphql` answer while the flag exists |
|---|---|
| production, default | **HTTP 503**, `text/html` body from `pub/errors/default/503.phtml`. No JSON. No `Retry-After`. [V `ExceptionHandler::handleBootstrapErrors()`, `magento2-base/pub/errors/503.php`, `processor.php:240-246`] |
| developer | **HTTP 500**, `text/plain`, body "1 exception(s): … Unable to proceed: the maintenance mode is enabled." with a trace. The developer-mode branch runs first. [V `ExceptionHandler::handle()` order, `handleDeveloperMode()`] |

What follows [I unless marked]:

- The storefront's Magento client must classify by status and content type before parsing JSON (PLAN §3.6 already says so). Treat 503 + HTML as "Magento in maintenance".
- Varnish does not cache a 503 and marks the object uncacheable. [V `varnish7.vcl:166-170`]
- `health_check.php` does not look at the maintenance flag, so Varnish keeps seeing a healthy backend and serves stale only for the 300-second grace, not the 3-day one. [V `magento2-base/pub/health_check.php` (no maintenance reference), `varnish7.vcl:13,239-254`] For deploys longer than five minutes, either raise `grace_period` in the generated VCL or make the deploy fail the health check on purpose.
- The exempt-IP list matches the *browser's* IP when the storefront forwards it, so staff can test through the storefront during maintenance.

---

# Part 4 — Local development

## 4.1 The pattern in the reference project

Source: `S/compose.yaml`, `S/docker/`, `S/cli/`, `S/README.md` ("Local development (Docker)"), `S/.env.example`. All [V] from those files.

| Service | Image | Notes |
|---|---|---|
| `php` | built from `docker/php/Dockerfile`, target `dev`: `php:8.5-fpm` + extensions (bcmath, ftp, gd, intl, opcache, pdo_mysql, soap, sockets, xsl, zip), Composer 2, Node 22 | Runs as the host UID/GID so bind-mounted files keep their owner. Repo mounted at `/var/www/html`. |
| `web` | `nginx:1.28` | A 14-line template that includes Magento's own `nginx.conf.sample`. Published on `127.0.0.1:8080`. |
| `db` | `mariadb:11.4` | Named volume. |
| `search` | `opensearchproject/opensearch:3` | Single node, security plugin off, 1 GB heap, disk threshold off. |
| `cache` | `valkey/valkey:8` | Cache (db 0), page cache (db 1), sessions (db 2). |
| `mail` | `axllent/mailpit` | UI on `127.0.0.1:8025`; Magento sends to `mail:1025`. |

- **No TLS, no Varnish, no RabbitMQ.** Plain HTTP on `localhost:8080`.
- **Install:** `./cli/setup` is one re-runnable script: checks Docker, creates `.env` from `.env.example`, writes `auth.json` from the keys, builds and starts the containers, `composer install`, then `setup:install` (ka_GE, GEL, `Asia/Tbilisi`, OpenSearch, Valkey for cache, page cache and sessions), developer mode, `shubo:georgia:setup --apply`, SMTP to Mailpit, `setup:upgrade`, demo catalog, cache flush, start `web`.
- **Commands:** wrappers run things in the `php` container as the host user: `cli/docker/magento`, `cli/docker/composer`, `cli/docker/shell`, `cli/docker/db`. Shared helpers in `cli/lib/common.sh`.
- **Hostnames:** Flitt's embedded form refuses `localhost`, so test orders use an `/etc/hosts` name (`<reference store>.test`) and the base URLs are changed to it.
- **Runtime:** the README names Docker Desktop, OrbStack or Rancher Desktop on macOS.
- The server itself runs without Docker.

Versions differ from Adobe's 2.4.9 requirements page, which lists PHP 8.5, Composer 2.10, MariaDB 12.3, MySQL 8.4, OpenSearch 3, RabbitMQ 4.3, Valkey 9, Varnish 8, nginx 1.30. [V https://experienceleague.adobe.com/en/docs/commerce-operations/installation-guide/system-requirements — read by an automated reader; confirm by eye] The reference stack (MariaDB 11.4, Valkey 8, nginx 1.28) works for that store but is not the listed matrix. [I]

## 4.2 Reproducing it in `magento/` with Varnish [I unless marked]

RabbitMQ: **not needed** (§1.3). Do not add it.

### Layout

```
magento/
  compose.yaml            php, web, varnish, db, search, cache, mail
  docker/php/Dockerfile, php.ini
  docker/nginx/default.conf.template
  docker/varnish/default.vcl        generated once by Magento, then committed
  cli/setup, cli/lib/common.sh, cli/docker/{magento,composer,shell,db}
  .env.example            no secret values committed
  composer.json, composer.lock, app/etc/config.php
  app/code/Shubo/…        the five copied modules + the new ones
```

### Changes from the reference compose file

- Add `varnish` (official `varnish` image; arm64 builds exist). Publish **Varnish**, not nginx, as the API port: `127.0.0.1:8080 → varnish:80`. Keep nginx internal as `web:8080`; publish it separately on another port for the admin if wanted.
- Magento ships VCL templates for Varnish 6 and 7 only (`--export-version` accepts up to 7), while the requirements page lists Varnish 8. Start with a Varnish 7 image and the `varnish7.vcl` template; trying 8 is a spike item. [V `module-page-cache/etc/` (varnish6.vcl, varnish7.vcl), `Model/Varnish/VclTemplateLocator.php`, `etc/config.xml:17-22`]
- Give the new compose project its own `name:` and ports so it can run beside the reference stack.
- Rancher Desktop: the shell already exports `DOCKER_HOST=unix://$HOME/.rd/docker.sock`, so `docker compose` works unchanged. Use the dockerd (moby) engine. All images above have arm64 variants. Keep binds on `127.0.0.1`.
- Hostnames in `/etc/hosts` → `127.0.0.1`: `shop.test` (Next.js), `api.shop.test` (Magento through Varnish), `admin.shop.test`. Flitt needs a real hostname for the storefront page (PLAN §3.7). TLS is optional locally; add a certificate tool and a TLS listener only if a browser feature demands it.

### Install steps

All commands run from `magento/`; `cli/docker/*` are the wrappers described above.

1. Start the base services.
   ```bash
   docker compose build php
   docker compose up -d --wait php db search cache mail
   ```
2. Create the project. Keyless, through the Mage-OS mirror (it carries `magento/project-community-edition` 2.4.9 [V metadata at `https://mirror.mage-os.org/p2/magento/project-community-edition.json`, checked 2026-11-19]):
   ```bash
   cli/docker/shell -c 'composer create-project --no-install \
     --repository-url=https://mirror.mage-os.org/ \
     magento/project-community-edition=2.4.9 /tmp/m2 \
     && rsync -a /tmp/m2/ /var/www/html/ && rm -rf /tmp/m2'
   cli/docker/composer config platform.php 8.5.4      # match the php image
   cli/docker/composer install
   ```
   With Adobe's repository instead: `--repository-url=https://repo.magento.com/` and Marketplace keys in the container's Composer `auth.json` (written by `cli/setup` from `.env`, never committed), as the reference script does. [V `S/cli/setup` section 3]
3. Install Magento (values come from `.env`; none shown here).
   ```bash
   cli/docker/magento setup:install \
     --base-url="http://api.shop.test:8080/" \
     --db-host=db --db-name="$DB_NAME" --db-user="$DB_USER" --db-password="$DB_PASSWORD" \
     --admin-firstname=Admin --admin-lastname=User --admin-email="$ADMIN_EMAIL" \
     --admin-user="$ADMIN_USER" --admin-password="$ADMIN_PASSWORD" --backend-frontname="$ADMIN_FRONTNAME" \
     --language=ka_GE --currency=GEL --timezone=Asia/Tbilisi --use-rewrites=1 \
     --search-engine=opensearch --opensearch-host=search --opensearch-port=9200 \
     --cache-backend=valkey --cache-backend-valkey-server=cache --cache-backend-valkey-db=0 \
     --session-save=valkey --session-save-valkey-host=cache --session-save-valkey-db=2
   cli/docker/magento deploy:mode:set developer
   ```
   Flags are the reference script's, minus the Valkey page cache (Varnish takes that role). [V `S/cli/setup` section 6]
4. Varnish.
   ```bash
   cli/docker/magento config:set system/full_page_cache/caching_application 2
   cli/docker/magento setup:config:set --http-cache-hosts=varnish:80
   cli/docker/magento varnish:vcl:generate --export-version=7 \
     --backend-host=web --backend-port=8080 --access-list=php \
     --output-file=var/default.vcl        # copy to docker/varnish/default.vcl, then:
   docker compose up -d --wait web varnish
   ```
   `--http-cache-hosts` format per Adobe's guide. [V https://experienceleague.adobe.com/en/docs/commerce-operations/configuration-guide/cache/use-varnish-cache] GraphQL caching needs the `full_page` cache type enabled (§2.5).
5. Headless settings (§3.1), local values:
   ```bash
   cli/docker/magento config:set --lock-env web/unsecure/base_url      http://api.shop.test:8080/
   cli/docker/magento config:set --lock-env web/secure/base_url        http://api.shop.test:8080/
   cli/docker/magento config:set --lock-env --scope=stores --scope-code=default web/unsecure/base_link_url http://shop.test:3000/
   cli/docker/magento config:set --lock-env --scope=stores --scope-code=default web/secure/base_link_url   http://shop.test:3000/
   cli/docker/magento config:set graphql/session/disable 1
   cli/docker/magento config:set webapi/jwtauth/customer_expiration <minutes>
   cli/docker/magento config:set system/smtp/transport smtp
   cli/docker/magento config:set system/smtp/host mail
   cli/docker/magento config:set system/smtp/port 1025
   ```
6. Copy the Shubo modules (read-only on the source side).
   ```bash
   rsync -a --exclude='.git' <reference store>/app/code/Shubo/ app/code/Shubo/
   cli/docker/composer require flittpayments/php-sdk:^1.0
   cli/docker/magento module:enable Shubo_Flitt Shubo_Qshpr Shubo_GeorgianCheckout Shubo_Ga4 Shubo_MetaPixel
   cli/docker/magento setup:upgrade
   cli/docker/magento shubo:georgia:setup --apply
   ```
   - `flittpayments/php-sdk` must be required at project level because Composer does not resolve modules in `app/code`. [V `S/README.md` "Shubo modules", `S/app/code/Shubo/Flitt/composer.json`]
   - None of the five modules requires a Hyvä package; they depend on core modules only. [V each module's `etc/module.xml` and `composer.json`]
   - They arrive switched off and are configured in the admin. Record the copied commit of each, as the reference README does. [V `S/README.md`]
   - The modules bring their own `CLAUDE.md` and `.claude/` folders; keep or exclude them deliberately.
7. Sample data. Core Luma sample data through the same repository:
   ```bash
   cli/docker/magento sampledata:deploy      # adds the sample-data packages and runs composer update
   cli/docker/magento setup:upgrade
   cli/docker/magento indexer:reindex && cli/docker/magento cache:flush
   ```
   - Needs developer mode; with repo.magento.com it needs the same keys. [V https://experienceleague.adobe.com/en/docs/commerce-operations/installation-guide/next-steps/sample-data/composer-packages]
   - The mirror carries the packages (`magento/module-catalog-sample-data` 100.4.x, `magento/sample-data-media`). [V mirror metadata, checked 2026-11-19]
   - It is an English, clothing catalog. The reference project has its own Georgian demo shoe catalog (`cli/data/sample-data` → `tools/sample-data/install.php`); `tools/` was outside what this research was allowed to read, so reusing it is a decision for the owner. [V `S/cli/data/sample-data`; I]
8. Cron, which the bridge worker and the MSI consumers need:
   ```bash
   docker compose exec -d php sh -c 'while true; do php bin/magento cron:run; sleep 60; done'
   ```
   Or add a small `cron` service to the compose file that does the same. [I]

## 4.3 What `Shubo_Ga4` and `Shubo_MetaPixel` need from the browser

Sources are the modules' own documents only.

### Shubo_Ga4

- Purchase and refund are sent **only from the server**, "as the visitor whose GA client and session ids were saved for the cart". [V `S/app/code/Shubo/Ga4/README.md`, `CLAUDE.md`]
- It reads from the request: cookie **`_ga`** (client id, `GA1.1.<id>`), cookie **`_ga_<stream>`** (session id), and analytics consent (the Hyvä consent cookie's `categories.analytics`, or Magento's `user_allowed_save_cookie`, or none). [V `Ga4/.claude/skills/shubo-ga4-tracking/reference/architecture.md` (`GaCookies`, `ConsentReader`), `flows.md` "Browser" step 1 and "Server" step 1]
- Saved per quote in `shubo_ga4_context` (`client_id`, `session_id`, `analytics_allowed`) "at add to cart, on the checkout page and at placement in the buyer's request". The first two are **frontend-area** observers. [V `architecture.md` table rows `SaveCheckoutContext … (frontend)` and "Table `shubo_ga4_context`"]
- At placement: the buyer's request ids if present, else the saved context. **No client id or no consent → the purchase is not sent.** [V `flows.md` "Server: purchase and refund" step 2; `CLAUDE.md` "Never invent a `client_id`"]
- IP and user agent are not listed as inputs for GA4. [V same documents]

### Shubo_MetaPixel

- Server copies of AddToCart, InitiateCheckout and Purchase share an event id with the browser copy so Meta counts once. Ids: `atc-<random>`, `ic-<quote id>-<contents hash>`, `purchase-<increment id>`. [V `MetaPixel/README.md`, `…/shubo-meta-pixel-tracking/reference/architecture.md` (`EventIds`)]
- It reads from the request: cookies **`_fbp`** and **`_fbc`**, the **client IP**, the **user agent**, the page URL, and marketing consent from cookies (Hyvä consent cookie `hyva_cookie_consent` → `categories.marketing`, or Magento's cookie notice, or a configured cookie). "The visitor's IP address, browser user agent and Meta's `_fbp` / `_fbc` cookies are sent as they are." [V `README.md` "Good to know" and "Consent", `architecture.md` (`ContextCollector`, `ConsentReader`), `configuration.md` consent table]
- Saved per quote in `shubo_metapixel_context` (`fbp`, `fbc`, `client_ip`, `user_agent`, `page_url`, `marketing_allowed`), written on add to cart and on the checkout page. "A cart without a row was never seen in a visitor's browser — no Purchase is sent for it." [V `architecture.md` "Table `shubo_metapixel_context`"]
- Purchase at placement: "context = the current request if it carries `_fbp`, else the cart's saved context". [V `flows.md` "Purchase"]
- Behind a proxy the module's troubleshooting says to configure the header Magento's `RemoteAddress` trusts. [V `troubleshooting.md` row "Server events without IP address"]

### What the storefront must do [I]

1. On every cart mutation and on `placeOrder` (POST, never the cached GETs), forward from the browser request:
   - `Cookie:` containing only `_ga`, `_ga_<stream>`, `_fbp`, `_fbc` and the consent cookie the modules are configured to read;
   - `User-Agent:` the browser's;
   - `X-Forwarded-For:` the browser's IP (Magento reads its first address [V §3.4]).
2. Emit the browser copies itself, with the **same event ids** for Meta (`purchase-<order number>` on the confirmation page; the `ic-…` id needs the quote id and hash, so expose it from Magento rather than recompute it).
3. Never send the GA4 purchase from the browser.
4. Write a consent cookie in a shape one of the modules' consent modes can read (MetaPixel's "another banner's cookie" mode takes a cookie name, JSON key and allowed values; GA4 has only the Hyvä and Magento modes).

Gap that needs code: the context is saved by Luma-side observers (`frontend` area, Luma controller events). GraphQL cart mutations do not run them. If the order is then placed without the buyer — which is exactly Flitt's pay-first flow when the reconciler places the order — there is no saved context and **no purchase event is sent**. A small companion module must save the context from GraphQL (an explicit `saveTrackingContext(cart_id)` mutation called at checkout start, or observers on the events the GraphQL cart path fires). This is not in PLAN §4's module list.

---

# 5. Module list

New modules, all under `app/code/Shubo/` [I]:

| Module | Responsibility | Depends on |
|---|---|---|
| `Shubo_NextCache` | Cache-tag bridge (§1.4–1.6): collect tags, outbox, worker, signed webhook, admin settings and status. | `Magento_PageCache`, `Magento_CacheInvalidate`, `Magento_Catalog`, `Magento_Cms`, `Magento_Cron` |
| `Shubo_HeadlessGraphQl` | `storefrontUrls`, `orderByCartId`, newsletter confirm and unsubscribe, hop limit for `route`. | `Magento_GraphQl`, `Magento_UrlRewriteGraphQl`, `Magento_QuoteGraphQl`, `Magento_SalesGraphQl`, `Magento_NewsletterGraphQl`, `Magento_CatalogUrlRewrite`, `Magento_CmsUrlRewrite` |
| `Shubo_TrackingGraphQl` | Save the GA4 and Meta visitor context for a cart from GraphQL; expose Meta event ids (§4.3). | `Shubo_Ga4`, `Shubo_MetaPixel`, `Magento_QuoteGraphQl` |
| `Shubo_FlittGraphQl`, `Shubo_QshprGraphQl`, `Shubo_GeorgianCheckoutGraphQl` | As PLAN §3.7. `Shubo_QshprGraphQl` also gets `shipmentTrackingByHash` (§3.2). | their base modules |
| (PLAN §4) content module, "view as customer", consent attribute | Unchanged by this research. | — |

Dropped: a module for e-mail template overrides (§3.2).

`Shubo_HeadlessGraphQl` layout:

```
app/code/Shubo/HeadlessGraphQl/
  registration.php, composer.json, README.md
  etc/module.xml
  etc/schema.graphqls                      SDL from §2.1–2.3
  etc/graphql/di.xml                       hop-limit plugin on the route resolver
  etc/config.xml, etc/adminhtml/system.xml shubo_headless/order_lookup/guest_max_age_hours
  Model/Resolver/StorefrontUrls.php
  Model/Resolver/OrderByCartId.php
  Model/Resolver/ConfirmNewsletterSubscription.php
  Model/Resolver/UnsubscribeNewsletterByCode.php
  Model/ResourceModel/StorefrontUrl.php    the SQL in §2.1
  Model/Order/FindByQuote.php
  Plugin/RouteHopLimit.php
  Test/Unit/…, Test/Integration/…          GraphQL integration tests per query
```

Settings introduced or changed by this document, in one place:

| Path | Value | Section |
|---|---|---|
| `web/*/base_url`, `web/*/base_link_url`, `web/*/base_media_url`, `admin/url/*` | see §3.1 | 3.1 |
| `graphql/session/disable` | 1 | 3.1 |
| `webapi/jwtauth/customer_expiration` | session length in minutes | 3.3 |
| `graphql/validation/maximum_alias_allowed` | raise if documents need it | 3.4 |
| `env.php` `graphql/disable_introspection` | true in production | 3.4 |
| `system/full_page_cache/caching_application` | 2 (Varnish); cache type `full_page` enabled | 2.5, 4.2 |
| `catalog/seo/generate_category_product_rewrites` | 0 (default) | 2.1 |
| `newsletter/subscription/confirm` | owner's choice; 1 needs the §2.3 route | 2.3 |
| `shubo_nextcache/*` | see §1.4 | 1.4 |

---

# 6. Where this differs from PLAN.md

| PLAN.md says | Finding |
|---|---|
| §3 diagram and §3.4: tags are published to **RabbitMQ** | Not needed. The `db` queue is the 2.4.9 default, and an outbox table is the better fit (§1.3). RabbitMQ also breaks commit ordering for this use. |
| §4: "Magento's store base URL is set to the storefront domain" | Set only `base_link_url`. `base_url` must stay on the Magento host (§3.1). |
| §3.5: "Raise the token lifetime in Magento admin" | Correct in spirit; the setting is `webapi/jwtauth/customer_expiration` (minutes). The older `oauth/access_token_lifetime/customer` has no effect on JWTs (§3.3). |
| §3.6: "Magento returns HTTP 200 with an `errors` array" | Only partly. 2.4.9 answers 401, 403, 400 and 500 for some GraphQL errors, and 503 HTML in maintenance (§2.5, §3.5). |
| §3.4: "Scheduled price changes have no save event" | Special-price dates do produce `cat_p_<id>` through an hourly cron, and the daily catalog-rule job emits bare `cat_p`/`cat_c` (§1.1). The short price lifetime is still a sensible backstop. |
| §3.4: tag list `cat_p_`, `cat_c_`, `cat_c_p_`, `cms_p_`, `cms_b_` + `config:<store>` | Add: `cms_b_<identifier>`, the bare tags, `gql_store_config_<id>` as the source of `config:`. `cat_c_p_<id>` is never on a GraphQL response, and tags are stripped by Varnish in production, so the storefront derives tags from data (§1.2). |
| §4: limits "depth 20, complexity 1000" | Also 10 aliases per query by default (§3.4). |
| §4 module table: "Email template overrides" | Not needed; mirror about seven paths instead (§3.2). |
| §3.7 "Analytics modules … has to be checked" | Checked: forward five cookies, user agent and IP; plus a new small module, or purchases placed by the reconciler are not reported (§4.3). |
| §3.4: Varnish "serves stale when Magento is unhealthy" | True for a failed health check. In maintenance mode the health check still passes, so stale is served for 300 s only (§3.5). |

Confirmed as written: `estimateShippingMethods` takes only country, region and postcode [V `module-quote-graph-ql/etc/schema.graphqls:561-565`]; order placement is locked per cart [V §2.2]; Flitt and Quickshipper callback URLs are built from the link URL [V §3.1].

---

# 7. Open questions a spike must answer

1. **Bridge write path under load.** Does write-through from CLI processes inside open transactions cause lock waits or deadlocks on `shubo_nextcache_pending` during a large import or full reindex? Does the MSI reservations consumer flush as expected?
2. **Commit ordering.** With the second Varnish purge in the worker, can a product save still leave old data in Varnish or Next.js? Test with a slow transaction.
3. **Tag volume.** How many distinct tags do one product save, one order (stock change) and a 5,000-row import produce on this catalog, with indexers on schedule? Tune `window_ms` and `max_tags` from that.
4. **Worker latency.** Is a 50-second looping cron job reliable under Magento's cron-group locking, or is a systemd unit needed on the server?
5. **`route` cost and failures.** Time `route` for product, category and CMS URLs behind Varnish. Reproduce the custom-rewrite 500 and the two-step redirect loop; confirm the hop-limit plugin fixes both. (P0-7, 2026-11-20: the loop reproduces, the 500 does not; see section 2.4. What remains is confirming that the plugin fixes the loop, in P1-6.)
6. **Base URL split.** With `base_url` on `api.` and `base_link_url` on the storefront: do all e-mails, the admin's "view on storefront" links, CMS `{{store url}}` directives, Flitt's return and callback URLs and Quickshipper's webhook registration come out right? Does the custom admin URL serve its static files correctly?
7. **GraphQL caching prerequisites.** Confirm `X-Magento-Cache-Id` is returned once `full_page` is enabled with Varnish, and that a POST whose variables contain the word "mutation" loses it.
8. **Varnish version.** Does the shipped `varnish7.vcl` load on Varnish 8, the version the requirements page lists?
9. **Analytics context.** Which events fire on GraphQL add-to-cart and `placeOrder`, and does forwarding cookies on `placeOrder` alone give GA4 and Meta a context? Prove the reconciler-placed order case.
10. **`graphql/session/disable = 1`.** Any side effect on the Shubo modules' GraphQL companions or on core checkout mutations?
11. **`orderByCartId` after Flitt's flows.** Is `sales_order.quote_id` always set for orders placed by the callback and the reconciler?
12. **`storefrontUrls` filters.** Does the category-product index join return exactly the products `products()` would return for the store (visibility, website, status), and how long does a full enumeration take?
13. **Preview targets.** Do protected Vercel preview deployments accept the webhook with the extra bypass header, and how should preview URLs be registered and removed?
14. **Requirements matrix.** Confirm by eye the versions on Adobe's 2.4.9 requirements page and decide whether production follows it or the reference stack.
