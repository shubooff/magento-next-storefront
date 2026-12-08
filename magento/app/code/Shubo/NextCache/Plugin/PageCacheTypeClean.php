<?php
declare(strict_types=1);

namespace Shubo\NextCache\Plugin;

use Magento\Framework\Cache\CacheConstants;
use Magento\PageCache\Model\Cache\Type;
use Shubo\NextCache\Model\Buffer;

/**
 * A clean of the whole full-page cache adds the flush-all marker. Not adminhtml_cache_refresh_type,
 * which also fires for every tag-scoped clean.
 */
class PageCacheTypeClean
{
    public function __construct(private readonly Buffer $buffer)
    {
    }

    /**
     * @param bool $result
     * @param string $mode
     * @param array $tags
     */
    public function afterClean(Type $subject, $result, $mode = CacheConstants::CLEANING_MODE_ALL, array $tags = [])
    {
        if ($mode === CacheConstants::CLEANING_MODE_ALL) {
            $this->buffer->addFlushAll();
        }
        return $result;
    }
}
