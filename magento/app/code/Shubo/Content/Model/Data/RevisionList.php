<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

use Shubo\Content\Api\Data\RevisionInterface;
use Shubo\Content\Api\Data\RevisionListInterface;

final class RevisionList implements RevisionListInterface
{
    /**
     * @param RevisionInterface[] $items
     */
    public function __construct(
        private readonly array $items,
        private readonly int $total,
        private readonly int $page,
        private readonly int $pageSize
    ) {
    }

    public function getItems(): array
    {
        return $this->items;
    }

    public function getTotal(): int
    {
        return $this->total;
    }

    public function getPage(): int
    {
        return $this->page;
    }

    public function getPageSize(): int
    {
        return $this->pageSize;
    }
}
