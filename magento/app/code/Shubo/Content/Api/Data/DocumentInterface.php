<?php
declare(strict_types=1);

namespace Shubo\Content\Api\Data;

/**
 * A document as the editor loads it: the draft, or the published tree when there is no draft, or an empty tree.
 */
interface DocumentInterface
{
    /**
     * `cms-page` or `cms-block`.
     *
     * @return string
     */
    public function getType(): string;

    /**
     * The page or block ID.
     *
     * @return int
     */
    public function getId(): int;

    /**
     * @return string
     */
    public function getTitle(): string;

    /**
     * @return string
     */
    public function getIdentifier(): string;

    /**
     * @return bool
     */
    public function getIsActive(): bool;

    /**
     * A page's content heading, which the storefront shows as the page's heading; null for a page without one and
     * for a block.
     *
     * @return string|null
     */
    public function getContentHeading(): ?string;

    /**
     * A page's meta description, which the storefront shows as the line under its content heading; null for a page
     * without one and for a block.
     *
     * @return string|null
     */
    public function getMetaDescription(): ?string;

    /**
     * Where a block is used: the categories, then the products, that select it; empty for a block no one selects
     * and for a page.
     *
     * @return \Shubo\Content\Api\Data\BlockUseInterface[]
     */
    public function getUsedOn(): array;

    /**
     * The tree as a JSON string.
     *
     * @return string
     */
    public function getJson(): string;

    /**
     * The block schema version of the tree.
     *
     * @return int
     */
    public function getSchemaVersion(): int;

    /**
     * Send it back with the next draft save, discard, restore or publish.
     *
     * @return int
     */
    public function getLockVersion(): int;

    /**
     * True when the draft differs from the published tree (or nothing is published yet and a draft exists).
     *
     * @return bool
     */
    public function getHasUnpublishedChanges(): bool;

    /**
     * ISO 8601, UTC.
     *
     * @return string|null
     */
    public function getDraftUpdatedAt(): ?string;

    /**
     * The revision number of the published tree; null before the first publish.
     *
     * @return int|null
     */
    public function getPublishedRevision(): ?int;

    /**
     * ISO 8601, UTC.
     *
     * @return string|null
     */
    public function getPublishedAt(): ?string;
}
