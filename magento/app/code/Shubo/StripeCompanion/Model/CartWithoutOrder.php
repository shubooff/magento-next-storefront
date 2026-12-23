<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * A cart that was to be paid with a card and has no order in Magento: its payment, if there is one,
 * is looked for at Stripe. Stripe's module closes such a cart when Magento fails after the charge; a process that dies
 * before that leaves it open.
 */
final class CartWithoutOrder
{
    public function __construct(
        public readonly int $id,
        /** Empty when none was kept: Magento reserves the number in memory, and a process that dies does not save it. */
        public readonly string $orderNumber,
        public readonly int $storeId,
        public readonly int $attempts = 0,
        /** The payment found by an earlier run, whose e-mails are not all out. */
        public readonly ?string $paymentId = null,
        public readonly bool $shopTold = false,
        /** Unix seconds: when the cart was made, and when it was last touched, which its closing did. */
        public readonly int $openedAt = 0,
        public readonly int $touchedAt = 0,
        public readonly bool $open = false,
        /** Everyone was told of the payment `$paymentId`. */
        public readonly bool $told = false,
        /** The shopper's address on the cart, never logged; empty when it has none. */
        public readonly string $email = ''
    ) {
    }

    /** Whether the shop's e-mail about this very payment is out. */
    public function shopKnowsOf(LostPayment $payment): bool
    {
        return $this->shopTold && $this->paymentId === $payment->id;
    }
}
