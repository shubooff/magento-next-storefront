<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * What the shop has to look at by itself at Stripe. Never throws: a notice that cannot be given stops nothing.
 */
interface ShopNoticeInterface
{
    /** A payment that was known does not exist under the shop's keys any more. */
    public function paymentGone(CartWithoutOrder $cart): void;

    public function searchKeepsFailing(CartWithoutOrder $cart): void;
}
