<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

use Shubo\Content\Api\Data\RevisionInterface;

final class Revision implements RevisionInterface
{
    public function __construct(
        private readonly int $revision,
        private readonly ?string $json,
        private readonly int $schemaVersion,
        private readonly string $createdAt,
        private readonly ?string $authorName,
        private readonly ?string $note,
        private readonly bool $isPublished
    ) {
    }

    public function getRevision(): int
    {
        return $this->revision;
    }

    public function getJson(): ?string
    {
        return $this->json;
    }

    public function getSchemaVersion(): int
    {
        return $this->schemaVersion;
    }

    public function getCreatedAt(): string
    {
        return $this->createdAt;
    }

    public function getAuthorName(): ?string
    {
        return $this->authorName;
    }

    public function getNote(): ?string
    {
        return $this->note;
    }

    public function getIsPublished(): bool
    {
        return $this->isPublished;
    }
}
