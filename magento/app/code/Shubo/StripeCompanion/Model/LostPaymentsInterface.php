<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * The payments at Stripe of carts that have no order.
 */
interface LostPaymentsInterface
{
    /**
     * The money Stripe has for the cart, the newest; one charged longer than LostPayment::BLOCK_SECONDS ago only when
     * nothing newer is there or in work. A search that fails is part of the answer, not an exception: what the known
     * payments say is still worth something then.
     *
     * @throws \Throwable when Stripe does not answer about a known payment, or is still working on one of the cart's
     */
    public function ofCart(CartWithoutOrder $cart, int $now): CartMoney;
}
