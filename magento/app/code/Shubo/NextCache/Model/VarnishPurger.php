<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model;

use Magento\CacheInvalidate\Model\PurgeCache;
use Magento\PageCache\Model\Config as PageCacheConfig;

/**
 * Purges Varnish again for a batch's tags before the storefront is called. Core purges at event time,
 * which for model saves is before commit, so a request in that gap can re-cache old data.
 */
class VarnishPurger
{
    public function __construct(
        private readonly PageCacheConfig $pageCacheConfig,
        private readonly PurgeCache $purgeCache
    ) {
    }

    /** @param string[] $tags Magento tags, or * for everything */
    public function purge(array $tags): bool
    {
        if ($tags === [] || (int) $this->pageCacheConfig->getType() !== PageCacheConfig::VARNISH
            || !$this->pageCacheConfig->isEnabled()) {
            return true;
        }
        $patterns = in_array(TagRules::FLUSH_ALL, $tags, true)
            ? ['.*']
            : array_map(static fn (string $tag): string => sprintf('((^|,)%s(,|$))', preg_quote($tag, '/')), $tags);
        return $this->purgeCache->sendPurgeRequest(array_values(array_unique($patterns)));
    }
}
