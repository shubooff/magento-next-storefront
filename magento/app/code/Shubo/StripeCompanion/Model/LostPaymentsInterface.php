<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * The payments at Stripe of carts that have no order.
 */
interface LostPaymentsInterface
{
    /**
     * The money Stripe has for the cart: taken or held, and not given back. Null when there is none.
     *
     * @throws \Throwable when Stripe does not answer, or is still working on a payment of the cart
     */
    public function ofCart(CartWithoutOrder $cart): ?LostPayment;
}
