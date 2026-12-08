<?php
declare(strict_types=1);

namespace Shubo\Content\Api\Data;

interface DraftSavedInterface
{
    /**
     * The new lock version.
     *
     * @return int
     */
    public function getLockVersion(): int;

    /**
     * ISO 8601, UTC.
     *
     * @return string
     */
    public function getSavedAt(): string;
}
