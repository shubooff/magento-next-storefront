<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model\Data;

use Shubo\E2eFixtures\Api\Data\BridgeTargetInterface;

class BridgeTarget implements BridgeTargetInterface
{
    public function __construct(
        private readonly string $code,
        private readonly string $state,
        private readonly int $queued,
        private readonly int $failures,
        private readonly string $lastSuccess,
        private readonly string $lastError
    ) {
    }

    public function getCode(): string
    {
        return $this->code;
    }

    public function getState(): string
    {
        return $this->state;
    }

    public function getQueued(): int
    {
        return $this->queued;
    }

    public function getFailures(): int
    {
        return $this->failures;
    }

    public function getLastSuccess(): string
    {
        return $this->lastSuccess;
    }

    public function getLastError(): string
    {
        return $this->lastError;
    }
}
