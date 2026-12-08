<?php
declare(strict_types=1);

namespace Shubo\NextCache\Observer;

use Magento\Framework\App\Cache\Tag\Resolver;
use Magento\Framework\Event\Observer;
use Magento\Framework\Event\ObserverInterface;
use Psr\Log\LoggerInterface;
use Shubo\NextCache\Model\Buffer;
use Shubo\NextCache\Model\Config;

/**
 * clean_cache_by_tags: resolves the tags at once, because indexers empty their shared context right
 * after the dispatch (spec 08, section 4.1).
 */
class CollectTags implements ObserverInterface
{
    public function __construct(
        private readonly Resolver $resolver,
        private readonly Buffer $buffer,
        private readonly Config $config,
        private readonly LoggerInterface $logger
    ) {
    }

    public function execute(Observer $observer): void
    {
        try {
            $object = $observer->getEvent()->getData('object');
            if (!is_object($object) || !$this->config->isEnabled()) {
                return;
            }
            $tags = $this->resolver->getTags($object);
            if ($tags !== []) {
                $this->buffer->add($tags);
            }
        } catch (\Throwable $e) {
            $this->logger->error('Resolving cache tags failed: ' . $e->getMessage(), ['exception' => $e]);
        }
    }
}
