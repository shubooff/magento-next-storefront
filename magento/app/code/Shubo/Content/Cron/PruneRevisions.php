<?php
declare(strict_types=1);

namespace Shubo\Content\Cron;

use Psr\Log\LoggerInterface;
use Shubo\Content\Model\RevisionPruner;

/** Daily: keeps the newest revisions of each document. */
class PruneRevisions
{
    public function __construct(private readonly RevisionPruner $pruner, private readonly LoggerInterface $logger)
    {
    }

    public function execute(): void
    {
        $removed = $this->pruner->prune();
        if ($removed > 0) {
            $this->logger->info(sprintf('Shubo_Content: pruned %d old revisions.', $removed));
        }
    }
}
