<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * The payments of a store's orders at Stripe.
 */
interface PaymentsInterface
{
    /** Whether Stripe's module is there to be asked. */
    public function available(): bool;

    /**
     * The payments Stripe's module made for the order, the newest first, as Stripe answers them now.
     *
     * @return list<Payment>
     * @throws \Throwable when Stripe or its module does not answer
     */
    public function ofOrder(string $orderNumber, int $storeId): array;

    /**
     * Cancels an open payment.
     *
     * @throws \Throwable when Stripe refuses (a payment made meanwhile) or does not answer
     */
    public function cancel(Payment $payment, int $storeId): void;
}
