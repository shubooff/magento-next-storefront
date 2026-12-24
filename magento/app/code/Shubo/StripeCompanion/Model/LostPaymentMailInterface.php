<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * The two e-mails about a payment without an order (D-225).
 */
interface LostPaymentMailInterface
{
    /** @throws \Throwable when it could not be sent */
    public function toShop(CartWithoutOrder $cart, LostPayment $payment): void;

    /** @throws \Throwable when it could not be sent */
    public function toShopper(CartWithoutOrder $cart, LostPayment $payment): void;
}
