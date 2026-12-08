<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Api\Data;

/**
 * @api
 */
interface ProductStateInterface
{
    /**
     * @return string
     */
    public function getSku(): string;

    /**
     * @return int
     */
    public function getId(): int;

    /**
     * @return string
     */
    public function getUrlKey(): string;

    /**
     * @return float|null null for types whose price comes from their parts (bundle, grouped, configurable)
     */
    public function getPrice(): ?float;

    /**
     * @return float
     */
    public function getQty(): float;

    /**
     * @return bool
     */
    public function getIsInStock(): bool;
}
