<?php
declare(strict_types=1);

namespace Shubo\Content\Api\Data;

/**
 * The categories, or the products, that select a block in any store view.
 */
interface BlockUseInterface
{
    /**
     * `category` or `product`.
     *
     * @return string
     */
    public function getKind(): string;

    /**
     * How many select it.
     *
     * @return int
     */
    public function getCount(): int;

    /**
     * The first ten names, sorted.
     *
     * @return string[]
     */
    public function getNames(): array;
}
