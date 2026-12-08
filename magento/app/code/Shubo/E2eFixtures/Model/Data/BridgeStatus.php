<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model\Data;

use Shubo\E2eFixtures\Api\Data\BridgeStatusInterface;
use Shubo\E2eFixtures\Api\Data\BridgeTargetInterface;

class BridgeStatus implements BridgeStatusInterface
{
    /**
     * @param BridgeTargetInterface[] $targets
     */
    public function __construct(
        private readonly bool $enabled,
        private readonly int $pending,
        private readonly array $targets
    ) {
    }

    public function getEnabled(): bool
    {
        return $this->enabled;
    }

    public function getPending(): int
    {
        return $this->pending;
    }

    public function getTargets(): array
    {
        return $this->targets;
    }
}
