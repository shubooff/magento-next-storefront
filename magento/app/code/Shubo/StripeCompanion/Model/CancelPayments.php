<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Psr\Log\LoggerInterface;

/**
 * Cancels at Stripe the open payments of orders Magento has canceled (spec 06 section 5.4, D-221): otherwise the
 * shopper could still pay, and Stripe's webhook would reopen an order whose stock is free again.
 *
 * A paid payment is left alone, and so is a held one, which is Stripe's module's to release. When Stripe does not
 * answer, or refuses, the order is tried again: after 1, 2, 4 … minutes, at most an hour apart. An order without any
 * payment is tried a few times too, then given up with an error in the log.
 */
class CancelPayments
{
    private const BATCH = 50;
    private const MAX_DELAY = 3600;
    /** Failed tries after which an order Stripe's module keeps no payment for is given up. */
    private const TRIES_WITHOUT_PAYMENT = 5;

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
            try {
                if ($this->store->isStillCanceled($order->id)) {
                    $this->store->close($order->id, $this->settle($order));
                }
            } catch (\Throwable $error) {
                $this->tryAgain($order, $error, $now);
            }
        }
    }

    private function tryAgain(CanceledOrder $order, \Throwable $error, int $now): void
    {
        $attempts = $order->attempts + 1;
        // The class alone: Stripe's messages name payment and account IDs.
        $context = ['order' => $order->number, 'attempts' => $attempts, 'error' => $error::class];
        $this->logger->warning('Shubo_StripeCompanion: a canceled order\'s payment may still be open at Stripe', $context);
        try {
            $this->store->retryAt($order->id, $attempts, $now + $this->delay($attempts));
        } catch (\Throwable $failure) {
            // Without its row the order is simply due again at the next run.
            $this->logger->error('Shubo_StripeCompanion: the next try could not be recorded', [
                'order' => $order->number,
                'error' => $failure::class,
            ]);
        }
    }

    /** What became of the order's payments. */
    private function settle(CanceledOrder $order): string
    {
        $payments = $this->payments->ofOrder($order->number, $order->storeId);
        if ($payments === [] && $order->attempts < self::TRIES_WITHOUT_PAYMENT) {
            throw new \RuntimeException('Stripe\'s module keeps no payment for the order');
        }
        if ($payments === []) {
            $this->logger->error('Shubo_StripeCompanion: no payment was found for a canceled order; check it at Stripe', [
                'order' => $order->number,
            ]);
        }
        $outcome = 'none';
        foreach ($payments as $payment) {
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
