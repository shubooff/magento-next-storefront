<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * Which canceled orders still need their payment at Stripe looked at, and what came of it.
 */
interface CancellationStoreInterface
{
    /**
     * @return list<CanceledOrder>
     */
    public function due(int $now, int $limit): array;

    /** Whether Magento still has the order canceled: a webhook reopens one that was paid meanwhile. */
    public function isStillCanceled(int $orderId): bool;

    public function close(int $orderId, string $outcome): void;

    public function retryAt(int $orderId, int $attempts, int $at): void;
}
