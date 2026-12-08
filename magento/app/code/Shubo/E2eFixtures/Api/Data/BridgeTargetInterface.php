<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Api\Data;

/**
 * @api
 */
interface BridgeTargetInterface
{
    /**
     * @return string
     */
    public function getCode(): string;

    /**
     * @return string ok, failing or suspended
     */
    public function getState(): string;

    /**
     * @return int
     */
    public function getQueued(): int;

    /**
     * @return int
     */
    public function getFailures(): int;

    /**
     * @return string
     */
    public function getLastSuccess(): string;

    /**
     * @return string
     */
    public function getLastError(): string;
}
