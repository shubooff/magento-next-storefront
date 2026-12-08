<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Convert;

/**
 * What Convert to visual could not carry over (spec 04, section 3.6), in the order found; a repeated item is listed
 * once with a count.
 */
final class Report
{
    /** @var array<string, int> */
    private array $items = [];

    public function add(string $item): void
    {
        $this->items[$item] = ($this->items[$item] ?? 0) + 1;
    }

    /** @return string[] */
    public function items(): array
    {
        $items = [];
        foreach ($this->items as $item => $count) {
            $items[] = $count > 1 ? sprintf('%s (%d times)', $item, $count) : $item;
        }
        return $items;
    }

    public function isEmpty(): bool
    {
        return $this->items === [];
    }
}
