<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Magento\Sales\Api\Data\OrderInterface;
use Magento\Sales\Model\Order;
use Psr\Log\LoggerInterface;

/**
 * Where an order's card payment stands. An order Magento has paid is answered from Magento alone. For one that waits
 * for its payment, is canceled, on hold or in review, Stripe is asked too: the money may be there before the webhook is, also when the
 * shopper paid in the moment of the cancellation, and then nobody may be told to pay or that nothing was taken.
 * Only an unpaid order that waits for its payment is answered with the client secret.
 */
class OrderPayment
{
    public function __construct(
        private readonly PaymentsInterface $payments,
        private readonly LoggerInterface $logger
    ) {
    }

    /**
     * @return array{status: string, order_number: string|null, grand_total: array{value: float, currency: string}|null, billing_country: string|null, client_secret: string|null}
     */
    public function read(?OrderInterface $order): array
    {
        if ($order === null || $order->getPayment()?->getMethod() !== CancellationStore::METHOD) {
            return $this->answer('NO_PAYMENT', $order);
        }
        return match ($order->getState()) {
            Order::STATE_PROCESSING, Order::STATE_COMPLETE, Order::STATE_CLOSED => $this->answer('PAID', $order),
            default => $this->ask($order),
        };
    }

    /**
     * @return array{status: string, order_number: string|null, grand_total: array{value: float, currency: string}|null, billing_country: string|null, client_secret: string|null}
     */
    private function ask(OrderInterface $order): array
    {
        $canceled = $order->getState() === Order::STATE_CANCELED;
        if (!$this->payments->available()) {
            return $this->answer($canceled ? 'CANCELED' : 'UNKNOWN', $order);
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
        // Any the money may have been taken for comes first: nobody is asked to pay an order again.
        foreach ($payments as $payment) {
            if ($payment->isPaid() || $payment->isHeld() || $payment->isProcessing()) {
                return $this->answer('RECEIVED', $order);
            }
        }
        if ($canceled) {
            return $this->answer('CANCELED', $order);
        }
        if ($order->getState() !== Order::STATE_PENDING_PAYMENT) {
            return $this->answer('UNKNOWN', $order);
        }
        foreach ($payments as $payment) {
            if ($payment->isOpen()) {
                return $payment->clientSecret === null
                    ? $this->answer('UNKNOWN', $order)
                    : $this->answer('UNPAID', $order, $payment->clientSecret);
            }
        }
        $closed = $payments !== [] && array_filter($payments, static fn (Payment $one): bool => !$one->isCanceled()) === [];
        return $this->answer($closed ? 'CANCELED' : 'UNKNOWN', $order);
    }

    /**
     * @return array{status: string, order_number: string|null, grand_total: array{value: float, currency: string}|null, billing_country: string|null, client_secret: string|null}
     */
    private function answer(
        string $status,
        ?OrderInterface $order,
        #[\SensitiveParameter] ?string $clientSecret = null
    ): array {
        return [
            'status' => $status,
            'order_number' => $order === null ? null : (string) $order->getIncrementId(),
            'grand_total' => $order === null
                ? null
                : ['value' => (float) $order->getGrandTotal(), 'currency' => (string) $order->getOrderCurrencyCode()],
            'billing_country' => $order?->getBillingAddress()?->getCountryId() ?: null,
            'client_secret' => $clientSecret,
        ];
    }
}
