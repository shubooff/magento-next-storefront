<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * A cart from which a card order was tried and that has no order in Magento: its payment, if there is one,
 * is looked for at Stripe. Stripe's module closes such a cart when Magento fails after the charge; a process that dies
 * before that leaves it open.
 */
final class CartWithoutOrder
{
    /** The cron job's looks come at least 15 minutes after the cart was touched, then 1 and 2 minutes apart. */
    public const KEEPS_FAILING = 3;

    public function __construct(
        public readonly int $id,
        public readonly string $orderNumber,
        public readonly int $storeId,
        /** Failed looks since the cart was last touched. */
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
        /** How often in a row Stripe's search gave the cron job no answer since this cart was last touched. */
        public readonly int $failedSearches = 0,
        /** Of which gone payments the shop was told (CartMoney::goneKey); a cart looked at again does not say it again. */
        public readonly string $goneSaid = '',
        /** The job is done with the cart as it is now, and looks at it no more. */
        public readonly bool $settled = false,
        /** Of the last look: which payments were gone (CartMoney::goneKey), and since which look; '' and 0 when none was. */
        public readonly string $goneKey = '',
        public readonly int $goneAt = 0
    ) {
    }

    /** Whether Stripe's search does not only fail now, but keeps failing: nobody waits for it any longer. */
    public function searchKeepsFailing(): bool
    {
        return $this->failedSearches >= self::KEEPS_FAILING;
    }

    /** Whether the shop's e-mail about this very payment is out. */
    public function shopKnowsOf(LostPayment $payment): bool
    {
        return $this->shopTold && $this->paymentId === $payment->id;
    }
}
