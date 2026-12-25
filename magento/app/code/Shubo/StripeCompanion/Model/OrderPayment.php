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
    /** Magento has saved the order by then, or never will: only the save is left after the charge. */
    private const PLACEMENT_SECONDS = 120;

    public function __construct(
        private readonly PaymentsInterface $payments,
        private readonly LoggerInterface $logger,
        private readonly LostPaymentStoreInterface $carts,
        private readonly LostPaymentsInterface $lost
    ) {
    }

    /**
     * The payment of a cart that has no order (D-225). Stripe is asked once a card order was tried from it. A cart closed
     * a moment ago with none found is not yet called unpaid, and money of a cart still open is not yet called lost: its
     * placement can still be running. Money older than LostPayment::BLOCK_SECONDS no longer counts: the shop can have
     * settled it without a refund, by an order made by hand, which nothing ties to this cart.
     *
     * @return array{status: string, order_number: string|null, grand_total: array{value: float, currency: string}|null, billing_country: string|null, shop_told: bool|null, client_secret: string|null}
     */
    public function readWithoutOrder(int $cartId, ?int $now = null): array
    {
        $now ??= time();
        $cart = $this->payments->available() ? $this->carts->find($cartId) : null;
        if ($cart === null) {
            return $this->answer('NO_PAYMENT', null);
        }
        try {
            $money = $this->lost->ofCart($cart, $now);
        } catch (\Throwable $error) {
            $this->logger->warning('Shubo_StripeCompanion: Stripe did not answer about a cart without an order', [
                'cart' => $cart->id,
                'error' => $error::class,
            ]);
            return $this->answer('UNKNOWN', null);
        }
        $payment = $money->payment;
        $goneAt = $this->carts->goneSince($cart, $money->goneKey(), $now);
        if ($payment === null || $now - $payment->createdAt > LostPayment::BLOCK_SECONDS) {
            // Without the search, nobody can say whether there is a payment the module lost its row of. An open cart does
            // not wait for that for ever (#713): the module has a row, each was read, and the job's looks failed too.
            $searched = $money->searchAnswered
                || ($cart->open && $money->hasRow && $cart->searchKeepsFailing());
            // A payment made under other keys: whether it was charged nobody can say, so it keeps the cart shut for as
            // long as a charge would, from the look that found it gone: it cannot have been charged after that (D-237).
            $gone = $goneAt !== null && $now - $goneAt <= LostPayment::BLOCK_SECONDS;
            if ($money->inWork || $gone || !$searched) {
                if ($money->searchError !== null) {
                    $this->logger->warning('Shubo_StripeCompanion: Stripe\'s search did not answer about a cart without an order', [
                        'cart' => $cart->id,
                        'error' => $money->searchError::class,
                    ]);
                    if ($cart->open && $cart->settled) {
                        $this->carts->lookAgain($cart);
                    }
                }
                return $this->answer('UNKNOWN', null);
            }
            // Stripe's module has its row of a payment even when the process dies right after the charge (run 51363845595): with
            // none found, no card was charged from an open cart, and another may be tried.
            if ($cart->open) {
                return $this->answer('NO_PAYMENT', null);
            }
            $young = $now - $cart->touchedAt < LostPaymentStore::QUIET_SECONDS;
            return $this->answer($young ? 'UNKNOWN' : 'NOTHING_TAKEN', null);
        }
        if ($cart->open && $now - $payment->createdAt < self::PLACEMENT_SECONDS) {
            return $this->answer('UNKNOWN', null);
        }
        // The order may have been saved while Stripe answered: the next look finds it.
        if ($this->carts->hasOrder($cart)) {
            return $this->answer('UNKNOWN', null);
        }
        return $this->answer(
            $payment->held ? 'HELD_WITHOUT_ORDER' : 'TAKEN_WITHOUT_ORDER',
            null,
            shopTold: $cart->shopKnowsOf($payment)
        );
    }

    /**
     * @return array{status: string, order_number: string|null, grand_total: array{value: float, currency: string}|null, billing_country: string|null, shop_told: bool|null, client_secret: string|null}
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
     * @return array{status: string, order_number: string|null, grand_total: array{value: float, currency: string}|null, billing_country: string|null, shop_told: bool|null, client_secret: string|null}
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
     * @return array{status: string, order_number: string|null, grand_total: array{value: float, currency: string}|null, billing_country: string|null, shop_told: bool|null, client_secret: string|null}
     */
    private function answer(
        string $status,
        ?OrderInterface $order,
        #[\SensitiveParameter] ?string $clientSecret = null,
        ?bool $shopTold = null
    ): array {
        return [
            'status' => $status,
            'order_number' => $order === null ? null : (string) $order->getIncrementId(),
            'grand_total' => $order === null
                ? null
                : ['value' => (float) $order->getGrandTotal(), 'currency' => (string) $order->getOrderCurrencyCode()],
            'billing_country' => $order?->getBillingAddress()?->getCountryId() ?: null,
            'shop_told' => $shopTold,
            'client_secret' => $clientSecret,
        ];
    }
}
