<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Convert;

/**
 * The blocks Convert to visual made, in order, and its report. An Image block's `source` is the path of its file
 * under `pub/media/`, still to copy into the upload folder.
 */
final class Conversion
{
    /** @param array<int, array<string, mixed>> $blocks */
    public function __construct(public readonly array $blocks, public readonly Report $report)
    {
    }
}
