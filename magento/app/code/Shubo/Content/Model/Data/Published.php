<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

use Shubo\Content\Api\Data\PublishedInterface;

final class Published implements PublishedInterface
{
    public function __construct(
        private readonly int $revision,
        private readonly string $publishedAt,
        private readonly int $lockVersion
    ) {
    }

    public function getRevision(): int
    {
        return $this->revision;
    }

    public function getPublishedAt(): string
    {
        return $this->publishedAt;
    }

    public function getLockVersion(): int
    {
        return $this->lockVersion;
    }
}
