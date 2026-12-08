<?php
declare(strict_types=1);

namespace Shubo\Content\Model\Data;

use Shubo\Content\Api\Data\EditorSessionStartedInterface;

final class EditorSessionStarted implements EditorSessionStartedInterface
{
    /**
     * @param string[] $permissions
     */
    public function __construct(
        private readonly string $token,
        private readonly int $expiresAt,
        private readonly string $storeCode,
        private readonly string $entityType,
        private readonly int $entityId,
        private readonly array $permissions
    ) {
    }

    public function getToken(): string
    {
        return $this->token;
    }

    public function getExpiresAt(): int
    {
        return $this->expiresAt;
    }

    public function getStoreCode(): string
    {
        return $this->storeCode;
    }

    public function getEntityType(): string
    {
        return $this->entityType;
    }

    public function getEntityId(): int
    {
        return $this->entityId;
    }

    public function getPermissions(): array
    {
        return $this->permissions;
    }
}
