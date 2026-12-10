<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model;

use Magento\CatalogRule\Model\Indexer\Rule\RuleProductProcessor;

/**
 * Brings catalogue-rule prices up to date before fixtures are recorded (#446, D-151). Magento indexes a catalogue
 * rule's prices for yesterday, today and tomorrow only; the daily `catalogrule_apply_all` job (01:00 in the store's
 * time zone) marks the rule index invalid and the every-minute `indexer_reindex_all_invalid` job rebuilds it and
 * cleans the caches of what it indexed. On a laptop asleep at that hour neither runs, so a few days later the rule has
 * no price for today, and a recording would write the products at their regular price.
 *
 * This does what the daily job does, and leaves the rebuild to the cron job: a rebuild in this web API request would
 * run without the plugins Magento declares for the `crontab` and `adminhtml` areas only, one of which adds a
 * configurable product's children to a rule's matches (CatalogRuleConfigurable's `ConfigurableProductHandler`), so the
 * children's rule prices would be lost. The caller waits until `status()` is `valid` again.
 */
class CatalogRulePrices
{
    public function __construct(private readonly RuleProductProcessor $ruleProducts)
    {
    }

    /** Marks the rule index invalid, as `catalogrule_apply_all` does; answers its status, `invalid`. */
    public function invalidate(): string
    {
        $this->ruleProducts->markIndexerAsInvalid();
        return $this->status();
    }

    /** `valid` once the cron job has rebuilt it, `working` while it does, `invalid` before. */
    public function status(): string
    {
        return (string)$this->ruleProducts->getIndexer()->getStatus();
    }
}
