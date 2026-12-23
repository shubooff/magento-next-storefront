<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * Money taken, or held, at Stripe for a cart Magento made no order of. The amount is in the currency's smallest unit,
 * as Stripe counts it.
 */
final class LostPayment
{
    public function __construct(
        public readonly string $id,
        public readonly bool $held,
        public readonly int $amount,
        public readonly string $currency,
        public readonly int $createdAt,
        public readonly bool $live
    ) {
    }
}
