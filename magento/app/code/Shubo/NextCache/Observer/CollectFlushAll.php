<?php
declare(strict_types=1);

namespace Shubo\NextCache\Observer;

use Magento\Framework\Event\Observer;
use Magento\Framework\Event\ObserverInterface;
use Shubo\NextCache\Model\Buffer;

/**
 * adminhtml_cache_flush_system and adminhtml_cache_flush_all ("Flush Magento Cache", cache:clean,
 * cache:flush): the flush-all marker.
 */
class CollectFlushAll implements ObserverInterface
{
    public function __construct(private readonly Buffer $buffer)
    {
    }

    public function execute(Observer $observer): void
    {
        $this->buffer->addFlushAll();
    }
}
