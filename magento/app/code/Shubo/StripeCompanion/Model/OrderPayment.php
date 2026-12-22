<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Magento\Sales\Api\Data\OrderInterface;
use Magento\Sales\Model\Order;
use Psr\Log\LoggerInterface;

/**
 * Where an order's card payment stands. Magento's state of the order decides first; Stripe is asked only about an order
 * that waits for its payment, and only an unpaid one is answered with its client secret.
 */
class OrderPayment
{
    public function __construct(
        private readonly PaymentsInterface $payments,
        private readonly LoggerInterface $logger
    ) {
    }

    /**
     * @return array{status: string, order_number: string|null, client_secret: string|null}
     */
    public function read(?OrderInterface $order): array
    {
        if ($order === null || $order->getPayment()?->getMethod() !== CancellationStore::METHOD) {
            return $this->answer('NO_PAYMENT', $order);
        }
        return match ($order->getState()) {
            Order::STATE_PROCESSING, Order::STATE_COMPLETE, Order::STATE_CLOSED => $this->answer('PAID', $order),
            Order::STATE_CANCELED => $this->answer('CANCELED', $order),
            Order::STATE_PENDING_PAYMENT => $this->ask($order),
            default => $this->answer('UNKNOWN', $order),
        };
    }

    /**
     * @return array{status: string, order_number: string|null, client_secret: string|null}
     */
    private function ask(OrderInterface $order): array
    {
        if (!$this->payments->available()) {
            return $this->answer('UNKNOWN', $order);
        }
        try {
            $payments = $this->payments->ofOrder((string) $order->getIncrementId(), (int) $order->getStoreId());
        } catch (\Throwable $error) {
            // The class alone: Stripe's messages name payment and account IDs.
            $this->logger->warning('Shubo_StripeCompanion: Stripe did not answer about an order\'s payment', [
                'order' => (string) $order->getIncrementId(),
                'error' => $error::class,
            ]);
            return $this->answer('UNKNOWN', $order);
        }
        // Any paid one first: nobody is asked to pay an order again.
        foreach ($payments as $payment) {
            if ($payment->isPaid() || $payment->isHeld()) {
                return $this->answer('PAID', $order);
            }
        }
        // Then any that Stripe still works on, which may yet be paid.
        foreach ($payments as $payment) {
            if (!$payment->isOpen() && !$payment->isCanceled()) {
                return $this->answer('UNKNOWN', $order);
            }
        }
        foreach ($payments as $payment) {
            if ($payment->isOpen()) {
                return $payment->clientSecret === null
                    ? $this->answer('UNKNOWN', $order)
                    : $this->answer('UNPAID', $order, $payment->clientSecret);
            }
        }
        return $this->answer($payments === [] ? 'UNKNOWN' : 'CANCELED', $order);
    }

    /**
     * @return array{status: string, order_number: string|null, client_secret: string|null}
     */
    private function answer(
        string $status,
        ?OrderInterface $order,
        #[\SensitiveParameter] ?string $clientSecret = null
    ): array {
        return [
            'status' => $status,
            'order_number' => $order === null ? null : (string) $order->getIncrementId(),
            'client_secret' => $clientSecret,
        ];
    }
}
