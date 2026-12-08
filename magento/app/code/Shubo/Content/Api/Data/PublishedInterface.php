<?php
declare(strict_types=1);

namespace Shubo\Content\Api\Data;

interface PublishedInterface
{
    /**
     * The new revision's number.
     *
     * @return int
     */
    public function getRevision(): int;

    /**
     * ISO 8601, UTC.
     *
     * @return string
     */
    public function getPublishedAt(): string;

    /**
     * Unchanged by a publish.
     *
     * @return int
     */
    public function getLockVersion(): int;
}
