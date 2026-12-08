<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Model\Data;

use Shubo\E2eFixtures\Api\Data\ProductStateInterface;

class ProductState implements ProductStateInterface
{
    public function __construct(
        private readonly string $sku,
        private readonly int $id,
        private readonly string $urlKey,
        private readonly ?float $price,
        private readonly float $qty,
        private readonly bool $isInStock
    ) {
    }

    public function getSku(): string
    {
        return $this->sku;
    }

    public function getId(): int
    {
        return $this->id;
    }

    public function getUrlKey(): string
    {
        return $this->urlKey;
    }

    public function getPrice(): ?float
    {
        return $this->price;
    }

    public function getQty(): float
    {
        return $this->qty;
    }

    public function getIsInStock(): bool
    {
        return $this->isInStock;
    }
}
