<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

use Shubo\Content\Api\Data\BlockUseInterface;

final class BlockUse implements BlockUseInterface
{
    /**
     * @param string[] $names
     */
    public function __construct(
        private readonly string $kind,
        private readonly int $count,
        private readonly array $names
    ) {
    }

    public function getKind(): string
    {
        return $this->kind;
    }

    public function getCount(): int
    {
        return $this->count;
    }

    public function getNames(): array
    {
        return $this->names;
    }
}
