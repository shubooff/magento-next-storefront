<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * What Stripe says of the payments of a cart without an order: by the rows Stripe's module keeps, and by Stripe's search,
 * which looks for one the module has lost its row of.
 */
final class CartMoney
{
    public function __construct(
        /** Taken or held, and not given back. */
        public readonly ?LostPayment $payment,
        /** A payment that was known no longer exists at Stripe: the shop's keys are of another account or mode. */
        public readonly bool $gone = false,
        /** Why the search gave no answer; it is asked only when the rows show no money. */
        public readonly ?\Throwable $searchError = null,
        /** The module has a row of the cart, and Stripe says of each that nothing was taken by it. */
        public readonly bool $knownUnpaid = false
    ) {
    }
}
