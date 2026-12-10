<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\CatalogRule\Model\Indexer\Rule\RuleProductProcessor;
use Magento\Framework\Indexer\Config\DependencyInfoProviderInterface;
use Magento\Framework\Indexer\IndexerRegistry;
use Magento\Framework\Indexer\StateInterface;

/**
 * Brings catalogue-rule prices up to date before fixtures are recorded (#446, D-151). Magento indexes a catalogue
 * rule's prices for yesterday, today and tomorrow only; the daily `catalogrule_apply_all` job (01:00 in the store's
 * time zone) marks the rule index invalid, which also invalidates the indexers that depend on it (the price index,
 * then the search index), and the every-minute `indexer_reindex_all_invalid` job rebuilds them and cleans the caches
 * of what it indexed. On a laptop asleep at that hour neither runs, so a few days later the rule has no price for
 * today, and a recording would write the products at their regular price.
 *
 * This does what the daily job does, and leaves the rebuild to the cron job: a rebuild in this web API request would
 * run without the plugins Magento declares for the `crontab` and `adminhtml` areas only, one of which adds a
 * configurable product's children to a rule's matches (CatalogRuleConfigurable's `ConfigurableProductHandler`), so the
 * children's rule prices would be lost. The caller waits until `status()` is `valid` again.
 */
class CatalogRulePrices
{
    /** The rule's own indexes; their dependents are found from Magento's indexer configuration. */
    private const RULE_INDEXERS = [RuleProductProcessor::INDEXER_ID, 'catalogrule_product'];

    public function __construct(
        private readonly RuleProductProcessor $ruleProducts,
        private readonly IndexerRegistry $indexers,
        private readonly DependencyInfoProviderInterface $dependencies
    ) {
    }

    /** Marks the rule index invalid, as `catalogrule_apply_all` does; answers the status, `invalid`. */
    public function invalidate(): string
    {
        $this->ruleProducts->markIndexerAsInvalid();
        return $this->status();
    }

    /**
     * `valid` once the rule indexes and every indexer that depends on them, however indirectly (the price and search
     * indexes), are valid again; `working` while one is rebuilt; otherwise `invalid`.
     */
    public function status(): string
    {
        $statuses = array_map(
            fn (string $id): string => (string)$this->indexers->get($id)->getStatus(),
            $this->watched()
        );
        if (in_array(StateInterface::STATUS_WORKING, $statuses, true)) {
            return StateInterface::STATUS_WORKING;
        }
        return array_diff($statuses, [StateInterface::STATUS_VALID]) === []
            ? StateInterface::STATUS_VALID
            : StateInterface::STATUS_INVALID;
    }

    /** @return string[] the rule indexes and their dependents, each once */
    public function watched(): array
    {
        $ids = self::RULE_INDEXERS;
        for ($i = 0; $i < count($ids); $i++) {
            foreach ($this->dependencies->getIndexerIdsToRunAfter($ids[$i]) as $next) {
                if (!in_array($next, $ids, true)) {
                    $ids[] = $next;
                }
            }
        }
        return $ids;
    }
}
