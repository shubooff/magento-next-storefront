<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Api\Data;

/**
 * @api
 */
interface BridgeStatusInterface
{
    /**
     * @return bool
     */
    public function getEnabled(): bool;

    /**
     * @return int tags waiting in the outbox for their batch window
     */
    public function getPending(): int;

    /**
     * @return \Shubo\E2eFixtures\Api\Data\BridgeTargetInterface[]
     */
    public function getTargets(): array;
}
