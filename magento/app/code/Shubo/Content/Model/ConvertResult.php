<?php
declare(strict_types=1);

namespace Shubo\Content\Model;

/** What Convert to visual made: how many blocks, and the list of what it could not carry over. */
final class ConvertResult
{
    /** @param string[] $notCarriedOver */
    public function __construct(
        public readonly string $title,
        public readonly int $blocks,
        public readonly array $notCarriedOver
    )
    {
    }
}
