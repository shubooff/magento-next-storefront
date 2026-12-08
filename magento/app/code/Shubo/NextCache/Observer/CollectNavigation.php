<?php
declare(strict_types=1);

namespace Shubo\NextCache\Observer;

use Magento\Framework\Event\Observer;
use Magento\Framework\Event\ObserverInterface;
use Magento\Store\Model\StoreManagerInterface;
use Psr\Log\LoggerInterface;
use Shubo\NextCache\Model\Buffer;
use Shubo\NextCache\Model\Config;

/**
 * Category save, delete and move: nav:<store> for every store. Category tags alone cannot tell a menu
 * change, because stock changes emit them too (spec 08, section 4.1).
 */
class CollectNavigation implements ObserverInterface
{
    public function __construct(
        private readonly Buffer $buffer,
        private readonly Config $config,
        private readonly StoreManagerInterface $storeManager,
        private readonly LoggerInterface $logger
    ) {
    }

    public function execute(Observer $observer): void
    {
        try {
            if (!$this->config->isEnabled()) {
                return;
            }
            $tags = [];
            foreach ($this->storeManager->getStores(false) as $store) {
                $tags[] = 'nav:' . $store->getCode();
            }
            $this->buffer->add($tags);
        } catch (\Throwable $e) {
            $this->logger->error('Collecting navigation tags failed: ' . $e->getMessage(), ['exception' => $e]);
        }
    }
}
