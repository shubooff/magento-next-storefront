<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

/**
 * The live tree of a page or block: what visitors see. Never a draft (spec 04, section 3.2).
 */
final class PublishedTree
{
    public function __construct(
        public readonly string $json,
        public readonly int $schemaVersion,
        /** The publish's `revision_no`, or null if its revision row is gone. */
        public readonly ?int $revision,
        /** ISO 8601 in UTC. */
        public readonly string $publishedAt
    ) {
    }
}
