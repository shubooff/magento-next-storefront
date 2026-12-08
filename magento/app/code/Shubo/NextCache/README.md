# Shubo_NextCache — the cache-tag bridge

Forwards Magento's cache tags to the Next.js storefront as signed webhooks, so the storefront refreshes
exactly what changed. Design: `docs/specs/08-magento-backend.md`, section 4; the storefront's side:
`docs/specs/01-magento-client-and-caching.md`, section 5.

## How it works

1. **Collect.** An observer on `clean_cache_by_tags` resolves the tags at once (indexers empty their
   context right after the dispatch); the full-flush events and a plugin on the page cache's
   `clean(all)` add the marker `*`; category save, delete and move add `nav:<store>`. Only catalogue, CMS,
   config and store tags pass the filter (`Model/TagRules.php`). Individual CMS tags and config tags are
   *immediate* (the storefront expires them at once); catalogue and bare tags never are.
2. **Outbox.** Web requests write once at shutdown, after their transaction; CLI, cron and consumers
   write on every dispatch. One multi-row upsert into `shubo_nextcache_pending`. Nothing here throws.
3. **Worker** (`Model/Worker.php`, cron group `shubo_nextcache`, every minute, a 50-second loop with a
   2-second tick, under a lock): fans pending tags older than the batching window out to each enabled
   target, adds `sku:<sku>` for `cat_p_<id>`, turns config tags into `config:<store code>`, collapses a
   family above 25 tags into its bare tag (`cat_p`, `cat_c`, `cms_p`, `cms_b`), caps a request at 100 tags,
   purges Varnish again for the same tags, then signs and POSTs. A 2xx deletes exactly the rows sent; any
   other answer keeps them and backs off (10 s × 3ⁿ, at most 30 minutes, with jitter), reusing the
   batch's delivery ID while its content is unchanged. A target failing for 24 hours has its set replaced
   by one full flush and is retried hourly (suspended).

Request headers: `X-Shubo-Delivery` (UUID), `X-Shubo-Timestamp` (unix seconds), `X-Shubo-Signature`
(`v1=` + hex HMAC-SHA256 of `timestamp + "." + body`). Body: spec 01, section 5.

## Configuration

Stores → Configuration → Advanced → Storefront Cache Bridge, or per environment with
`bin/magento config:set --lock-env` (`cli/setup` does this locally):

| Path | Meaning |
|---|---|
| `shubo_nextcache/general/enabled` | Collect and send (default off) |
| `shubo_nextcache/target_primary/{enabled,url,secret,header}` | Target 1: production, or the local storefront |
| `shubo_nextcache/target_secondary/{enabled,url,secret,header}` | Target 2: staging |
| `shubo_nextcache/batch/{window_ms,collapse_after,max_tags,flush_all_min_interval}` | 2000, 25, 100, 300 |
| `shubo_nextcache/http/timeout` | Seconds per request (5) |
| `shubo_nextcache/retry/give_up_after` | Hours before a failing target is suspended (24) |

`secret` is the storefront's `REVALIDATE_HMAC_SECRET` (stored encrypted); `header` is an optional
`Name: value` sent with every request. To rotate a secret, give the storefront the new one as current and
the old one as `REVALIDATE_HMAC_SECRET_PREVIOUS`, then change it here.

## Commands

- `bin/magento shubo:nextcache:status` — targets, queued tags, failures, next attempt, last error.
- `bin/magento shubo:nextcache:send <tag…>` / `--all` — queue tags (or a full flush) through the outbox.
- `bin/magento shubo:nextcache:drain` — the worker (`--once` for one pass without the batching window,
  `--retry-now` to clear back-offs and suspensions first, `--max-runtime=<s>`).

Log: `var/log/shubo_nextcache.log`, one line per request with its first ten tags.

## For other modules

Changes that emit no cache tag of their own (a swatch image, for example) queue tags through
`Shubo\NextCache\Api\TagQueueInterface` (`add(array $tags)`, `addFlushAll()`). It does nothing when the
bridge is disabled and never throws. Depend on it softly (check that the module is enabled) if the bridge
may be absent.

## Tests

`magento/cli/test unit` (tag rules, batch planning, signing) and `magento/cli/test integration`
(`Test/Integration/WorkerTest.php`: outbox, back-off, delivery-ID reuse, collapse and full flush against the
test database with a recording sender).
