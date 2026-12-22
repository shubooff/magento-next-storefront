<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * A canceled order whose payment at Stripe has still to be looked at.
 */
final class CanceledOrder
{
    public function __construct(
        public readonly int $id,
        public readonly string $number,
        public readonly int $storeId,
        public readonly int $attempts
    ) {
    }
}
