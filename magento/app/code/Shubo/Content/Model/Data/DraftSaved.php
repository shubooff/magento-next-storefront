<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

use Shubo\Content\Api\Data\DraftSavedInterface;

final class DraftSaved implements DraftSavedInterface
{
    public function __construct(private readonly int $lockVersion, private readonly string $savedAt)
    {
    }

    public function getLockVersion(): int
    {
        return $this->lockVersion;
    }

    public function getSavedAt(): string
    {
        return $this->savedAt;
    }
}
