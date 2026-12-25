<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

use Shubo\Content\Api\Data\BlockUseInterface;
use Shubo\Content\Api\Data\DocumentInterface;

final class Document implements DocumentInterface
{
    /**
     * @param BlockUseInterface[] $usedOn
     */
    public function __construct(
        private readonly string $type,
        private readonly int $id,
        private readonly string $title,
        private readonly string $identifier,
        private readonly bool $isActive,
        private readonly ?string $contentHeading,
        private readonly ?string $metaDescription,
        private readonly array $usedOn,
        private readonly string $json,
        private readonly int $schemaVersion,
        private readonly int $lockVersion,
        private readonly bool $hasUnpublishedChanges,
        private readonly ?string $draftUpdatedAt,
        private readonly ?int $publishedRevision,
        private readonly ?string $publishedAt
    ) {
    }

    public function getType(): string
    {
        return $this->type;
    }

    public function getId(): int
    {
        return $this->id;
    }

    public function getTitle(): string
    {
        return $this->title;
    }

    public function getIdentifier(): string
    {
        return $this->identifier;
    }

    public function getIsActive(): bool
    {
        return $this->isActive;
    }

    public function getContentHeading(): ?string
    {
        return $this->contentHeading;
    }

    public function getMetaDescription(): ?string
    {
        return $this->metaDescription;
    }

    public function getUsedOn(): array
    {
        return $this->usedOn;
    }

    public function getJson(): string
    {
        return $this->json;
    }

    public function getSchemaVersion(): int
    {
        return $this->schemaVersion;
    }

    public function getLockVersion(): int
    {
        return $this->lockVersion;
    }

    public function getHasUnpublishedChanges(): bool
    {
        return $this->hasUnpublishedChanges;
    }

    public function getDraftUpdatedAt(): ?string
    {
        return $this->draftUpdatedAt;
    }

    public function getPublishedRevision(): ?int
    {
        return $this->publishedRevision;
    }

    public function getPublishedAt(): ?string
    {
        return $this->publishedAt;
    }
}
