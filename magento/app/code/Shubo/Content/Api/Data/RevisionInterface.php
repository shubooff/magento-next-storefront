<?php
declare(strict_types=1);

namespace Shubo\Content\Api\Data;

interface RevisionInterface
{
    /**
     * The revision number, counting from 1 per document.
     *
     * @return int
     */
    public function getRevision(): int;

    /**
     * The tree as a JSON string; null in a list.
     *
     * @return string|null
     */
    public function getJson(): ?string;

    /**
     * @return int
     */
    public function getSchemaVersion(): int;

    /**
     * ISO 8601, UTC.
     *
     * @return string
     */
    public function getCreatedAt(): string;

    /**
     * The publishing admin's user name when it was published.
     *
     * @return string|null
     */
    public function getAuthorName(): ?string;

    /**
     * @return string|null
     */
    public function getNote(): ?string;

    /**
     * Whether this is the published revision.
     *
     * @return bool
     */
    public function getIsPublished(): bool;
}
