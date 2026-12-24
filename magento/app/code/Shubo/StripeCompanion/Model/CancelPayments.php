<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Psr\Log\LoggerInterface;

/**
 * Cancels at Stripe the open payments of orders Magento has canceled (spec 06 section 5.4, D-221): otherwise the
 * shopper could still pay, and Stripe's webhook would reopen an order whose stock is free again.
 *
 * A paid payment is left alone, and so is a held one, which is Stripe's module's to release. When Stripe does not
 * answer, or refuses, the order is tried again: after 1, 2, 4 … minutes, at most an hour apart. It stays in
 * the list until Stripe has said that its payment is closed. One whose payment is not found is looked at once a day
 * after five tries, each time with an error in the log.
 */
class CancelPayments
{
    private const BATCH = 50;
    private const MAX_DELAY = 3600;
    /** Once a day, for an order Stripe's module keeps no payment for after so many tries. */
    private const MISSING_DELAY = 86400;
    private const MISSING_TRIES = 5;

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
        $began = time();
        $now ??= $began;
        foreach ($this->store->due($now, self::BATCH) as $order) {
            try {
                if ($this->store->isStillCanceled($order->id)) {
                    $this->store->close($order->id, $this->settle($order));
                }
            } catch (\Throwable $error) {
                // From this failure on, not from the run's start: a run whose calls time out takes minutes.
                $this->tryAgain($order, $error, $now + time() - $began);
            }
        }
    }

    private function tryAgain(CanceledOrder $order, \Throwable $error, int $now): void
    {
        $attempts = $order->attempts + 1;
        $missing = $error instanceof PaymentNotFound && $attempts > self::MISSING_TRIES;
        // The class alone: Stripe's messages name payment and account IDs.
        $context = ['order' => $order->number, 'attempts' => $attempts, 'error' => $error::class];
        if ($missing) {
            $this->logger->error('Shubo_StripeCompanion: no payment was found for a canceled order; check it at Stripe', $context);
        } else {
            $this->logger->warning('Shubo_StripeCompanion: a canceled order\'s payment may still be open at Stripe', $context);
        }
        try {
            $this->store->retryAt($order->id, $attempts, $now + ($missing ? self::MISSING_DELAY : $this->delay($attempts)));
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
        if ($payments === []) {
            throw new PaymentNotFound('Stripe\'s module keeps no payment for the order');
        }
        $outcome = null;
        foreach ($payments as $payment) {
            if ($payment->isOpen()) {
                $this->payments->cancel($payment, $order->storeId);
                $outcome = $outcome ?? 'canceled';
            } elseif ($payment->isPaid()) {
                $outcome = 'paid';
            } elseif ($payment->isHeld()) {
                $outcome = $outcome === 'paid' ? $outcome : 'held';
            } elseif ($payment->isCanceled()) {
                $outcome = $outcome ?? 'canceled';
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
