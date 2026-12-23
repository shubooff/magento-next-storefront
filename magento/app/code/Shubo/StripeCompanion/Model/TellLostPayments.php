<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Psr\Log\LoggerInterface;

/**
 * Tells the shop, then the shopper, of a card payment Magento made no order of (spec 06 section 5.4, D-225): when
 * Magento fails after the charge, Stripe's module closes the cart and nothing gives the money back.
 *
 * It starts from Magento: a closed cart with no order row at all. Only then Stripe is asked, and the orders are read
 * once more right before anyone is told, so a paid order is never named. The shop's e-mail goes first and is tried
 * again until it is out. It moves no money: the shop decides.
 */
class TellLostPayments
{
    private const BATCH = 50;
    private const MAX_DELAY = 3600;
    private const SEARCH_SECONDS = 3600;

    public function __construct(
        private readonly LostPaymentStoreInterface $store,
        private readonly LostPaymentsInterface $payments,
        private readonly PaymentsInterface $stripe,
        private readonly LostPaymentMailInterface $mail,
        private readonly LoggerInterface $logger
    ) {
    }

    public function run(?int $now = null): void
    {
        if (!$this->stripe->available()) {
            return;
        }
        $began = time();
        $now ??= $began;
        foreach ($this->store->due($now, self::BATCH) as $cart) {
            try {
                $this->settle($cart, $now);
            } catch (\Throwable $error) {
                $this->tryAgain($cart, $error, $now + time() - $began);
            }
        }
    }

    private function settle(ClosedCart $cart, int $now): void
    {
        $payment = $this->payments->ofCart($cart);
        if ($payment === null) {
            // Stripe's search can be behind: nothing found is believed only an hour after the cart was closed.
            if ($cart->paymentId === null && $now - $cart->closedAt < self::SEARCH_SECONDS) {
                $this->store->retryAt($cart, $cart->attempts, $now + LostPaymentStore::QUIET_SECONDS);
                return;
            }
            // One found before was given back meanwhile: the shop was quicker than the e-mail.
            $this->store->close($cart, $cart->paymentId === null ? 'none' : 'returned');
            return;
        }
        // The second look, after Stripe's answer and right before the e-mail.
        if ($this->store->hasOrder($cart)) {
            $this->store->close($cart, 'ordered');
            return;
        }
        $this->store->found($cart, $payment);
        if (!$cart->shopTold) {
            $this->logger->critical('Shubo_StripeCompanion: a card payment has no order; the shop is told by e-mail', [
                'order_number' => $cart->orderNumber,
                'cart' => $cart->id,
            ]);
            $this->mail->toShop($cart, $payment);
            $this->store->shopTold($cart, $now);
        }
        $this->mail->toShopper($cart, $payment);
        $this->store->close($cart, 'told');
    }

    private function tryAgain(ClosedCart $cart, \Throwable $error, int $now): void
    {
        $attempts = $cart->attempts + 1;
        // The class alone: Stripe's messages name payment and account IDs, a mail server's an address.
        $context = ['cart' => $cart->id, 'attempts' => $attempts, 'error' => $error::class];
        $this->logger->error('Shubo_StripeCompanion: a cart without an order is looked at again later', $context);
        try {
            $this->store->retryAt($cart, $attempts, $now + min(self::MAX_DELAY, 60 * 2 ** min($attempts - 1, 10)));
        } catch (\Throwable $failure) {
            $this->logger->error('Shubo_StripeCompanion: the next look could not be recorded', [
                'cart' => $cart->id,
                'error' => $failure::class,
            ]);
        }
    }
}
