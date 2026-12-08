<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Plugin;

use Magento\Framework\Event\ManagerInterface as EventManager;
use Magento\Framework\Indexer\CacheContext;
use Magento\UrlRewrite\Model\UrlRewrite;
use Psr\Log\LoggerInterface;
use Shubo\HeadlessGraphQl\Model\RewriteChain;

/**
 * Around UrlRewrite::cleanEntitiesCache(), which core runs after saving or deleting a URL rewrite: for a custom rewrite
 * it follows the redirect chain from the target (and from the former target) without a limit, so saving the second
 * rewrite of a loop never returns. When a chain is longer than RewriteChain::MAX_HOPS, core is skipped: the entity a
 * chain that does end leads to is cleaned here, as core would, and the looping chain is logged (it leads to no entity).
 */
class UrlRewriteCacheClean
{
    private const CUSTOM = 'custom';

    /**
     * @param array<string, string> $entityToCacheTagMap rewrite entity type => cache tag, as core's UrlRewrite gets it
     */
    public function __construct(
        private readonly RewriteChain $chain,
        private readonly CacheContext $cacheContext,
        private readonly EventManager $eventManager,
        private readonly LoggerInterface $logger,
        private readonly array $entityToCacheTagMap = [],
    ) {
    }

    public function aroundCleanEntitiesCache(UrlRewrite $subject, callable $proceed): mixed
    {
        if ($subject->isEmpty() || $subject->getData('entity_type') !== self::CUSTOM) {
            return $proceed();
        }
        $paths = [[(string) $subject->getData('target_path'), (int) $subject->getData('store_id')]];
        if ($subject->getOrigData() && $subject->getOrigData('target_path') !== $subject->getData('target_path')) {
            $paths[] = [(string) $subject->getOrigData('target_path'), (int) $subject->getOrigData('store_id')];
        }
        $walks = [];
        $loops = false;
        foreach ($paths as [$path, $storeId]) {
            $walk = $this->chain->followRedirects($path, $storeId);
            if (!$walk['ends']) {
                $loops = true;
                $this->logger->warning('Shubo_HeadlessGraphQl: URL rewrite chain longer than the hop limit; cache not cleaned', [
                    'request_path' => $subject->getData('request_path'),
                    'target_path' => $path,
                    'store_id' => $storeId,
                    'max_hops' => RewriteChain::MAX_HOPS,
                ]);
            }
            $walks[] = $walk;
        }
        if (!$loops) {
            return $proceed();
        }
        foreach ($walks as $walk) {
            $rewrite = $walk['rewrite'];
            $tag = $rewrite === null ? null : ($this->entityToCacheTagMap[(string) $rewrite->getEntityType()] ?? null);
            if ($tag !== null) {
                $this->cacheContext->registerEntities($tag, [(int) $rewrite->getEntityId()]);
                $this->eventManager->dispatch('clean_cache_by_tags', ['object' => $this->cacheContext]);
            }
        }
        return null;
    }
}
