<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * A closed cart that was to be paid with a card and has no order in Magento: its payment, if there is one, is looked
 * for at Stripe.
 */
final class ClosedCart
{
    public function __construct(
        public readonly int $id,
        public readonly string $orderNumber,
        public readonly int $storeId,
        public readonly int $attempts = 0,
        /** The payment found by an earlier run, whose e-mails are not all out. */
        public readonly ?string $paymentId = null,
        public readonly bool $shopTold = false
    ) {
    }
}
