<?php
declare(strict_types=1);

namespace Shubo\Content\Api\Data;

interface RevisionListInterface
{
    /**
     * Newest first, without their trees.
     *
     * @return \Shubo\Content\Api\Data\RevisionInterface[]
     */
    public function getItems(): array;

    /**
     * @return int
     */
    public function getTotal(): int;

    /**
     * @return int
     */
    public function getPage(): int;

    /**
     * @return int
     */
    public function getPageSize(): int;
}
