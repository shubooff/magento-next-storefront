<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Psr\Log\LoggerInterface;

/**
 * Cancels at Stripe the open payments of orders Magento has canceled (spec 06 section 5.4, D-221): otherwise the
 * shopper could still pay, and Stripe's webhook would reopen an order whose stock is free again.
 *
 * A paid payment is left alone, and so is a held one, which is Stripe's module's to release. When Stripe does not
 * answer, or refuses, the order is tried again: after 1, 2, 4 … minutes, at most an hour apart.
 */
class CancelPayments
{
    private const BATCH = 50;
    private const MAX_DELAY = 3600;

    public function __construct(
        private readonly CancellationStoreInterface $store,
        private readonly PaymentsInterface $payments,
        private readonly LoggerInterface $logger
    ) {
    }

    public function run(?int $now = null): void
    {
        if (!$this->payments->available()) {
            return;
        }
        $now ??= time();
        foreach ($this->store->due($now, self::BATCH) as $order) {
            if (!$this->store->isStillCanceled($order->id)) {
                continue;
            }
            try {
                $this->store->close($order->id, $this->settle($order));
            } catch (\Throwable $error) {
                $attempts = $order->attempts + 1;
                $this->store->retryAt($order->id, $attempts, $now + $this->delay($attempts));
                // The class alone: Stripe's messages name payment and account IDs.
                $this->logger->warning('Shubo_StripeCompanion: a canceled order\'s payment is still open at Stripe', [
                    'order' => $order->number,
                    'attempts' => $attempts,
                    'error' => $error::class,
                ]);
            }
        }
    }

    /** What became of the order's payments. */
    private function settle(CanceledOrder $order): string
    {
        $outcome = 'none';
        foreach ($this->payments->ofOrder($order->number, $order->storeId) as $payment) {
            if ($payment->isOpen()) {
                $this->payments->cancel($payment, $order->storeId);
                $outcome = $outcome === 'none' ? 'canceled' : $outcome;
            } elseif ($payment->isPaid()) {
                $outcome = 'paid';
            } elseif ($payment->isHeld()) {
                $outcome = $outcome === 'paid' ? $outcome : 'held';
            } elseif ($payment->isCanceled()) {
                $outcome = $outcome === 'none' ? 'canceled' : $outcome;
            } else {
                throw new \RuntimeException('Stripe is still working on the payment');
            }
        }
        return $outcome;
    }

    private function delay(int $attempts): int
    {
        return min(self::MAX_DELAY, 60 * 2 ** min($attempts - 1, 10));
    }
}
