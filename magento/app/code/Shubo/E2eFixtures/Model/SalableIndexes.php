<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\Framework\Indexer\ConfigInterface;
use Magento\Framework\Indexer\IndexerRegistry;
use Magento\Framework\Indexer\StateInterface;

/**
 * Makes the fixture products salable before the board carts and the fixture order are built (#458). `Quote::addProduct`
 * refuses a product the stock index does not hold as salable ("Product that you are trying to add is not available.").
 * An indexer updated on save is current already; one updated by schedule waits for `cron`, which `cli/setup` stops,
 * so on a fresh install (Magento 2.4.9 installs its indexers by schedule) or on staging the products just saved are
 * not yet in the stock and price indexes. Those indexers are rebuilt here, in the CLI command, as
 * `bin/magento indexer:reindex` would; `cli/setup` rebuilds every indexer again after the fixtures.
 */
class SalableIndexes
{
    /** The stock indexes (legacy and MSI) and the price index, which the salable check reads. */
    public const INDEXERS = ['cataloginventory_stock', 'inventory', 'catalog_product_price'];

    public function __construct(
        private readonly IndexerRegistry $indexers,
        private readonly ConfigInterface $config
    ) {
    }

    /** @return string[] the indexers rebuilt */
    public function refresh(): array
    {
        $declared = $this->config->getIndexers();
        $rebuilt = [];
        foreach (self::INDEXERS as $id) {
            if (!isset($declared[$id])) {
                continue;
            }
            $indexer = $this->indexers->get($id);
            if (!$indexer->isScheduled() && $indexer->getStatus() === StateInterface::STATUS_VALID) {
                continue;
            }
            $indexer->reindexAll();
            $rebuilt[] = $id;
        }
        return $rebuilt;
    }
}
