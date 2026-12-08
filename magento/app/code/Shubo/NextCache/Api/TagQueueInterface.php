<?php
declare(strict_types=1);

namespace Shubo\NextCache\Api;

/**
 * Queues tags for the storefront through the bridge's outbox, for changes that emit no cache tag of
 * their own (a swatch image, for example). Does nothing when the bridge is disabled; never throws.
 */
interface TagQueueInterface
{
    /**
     * @param string[] $tags Magento cache tags (cat_p_12, cat_p, cms_b_footer, gql_store_config_1, ...) or nav:<store code>;
     *                       tags the bridge does not forward are dropped
     */
    public function add(array $tags): void;

    /** Queues a full flush: the storefront refreshes every entry (at most once per 5 minutes). */
    public function addFlushAll(): void;
}
