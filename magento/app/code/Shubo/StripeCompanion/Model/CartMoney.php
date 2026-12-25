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
        /**
         * Until when a payment may have been charged that was known and no longer exists at Stripe (the shop's keys are of another account
         * or mode): Stripe cannot say when it was, so it is the later of the module's keeping it and the cart's last
         * touch. Null when all still exist.
         */
        public readonly ?int $goneAt = null,
        /** Why the search gave no answer; it is asked only when the rows show no money of the last days. */
        public readonly ?\Throwable $searchError = null,
        /**
         * The module has a row of the cart, and Stripe says of each that nothing was taken by it, or longer ago than
         * LostPayment::BLOCK_SECONDS. Not so beside a payment that is gone.
         */
        public readonly bool $knownFree = false,
        /** The search was asked, and answered. */
        public readonly bool $searchAnswered = false
    ) {
    }
}
