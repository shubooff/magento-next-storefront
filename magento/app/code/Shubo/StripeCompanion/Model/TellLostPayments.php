<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Psr\Log\LoggerInterface;
use Psr\Log\LogLevel;

/**
 * Tells the shop, then the shopper, of a card payment Magento made no order of (spec 06 section 5.4, D-225): when
 * Magento fails after the charge, Stripe's module closes the cart and nothing gives the money back.
 *
 * It starts from Magento: a cart from which a card order was tried, with no order row at all. Only then Stripe is asked,
 * and the orders are read once more right before anyone is told, so a paid order is never named. The shop's e-mail goes
 * first and is tried again until it is out. A process that dies between an e-mail and its record sends it once more:
 * twice is better than never. It moves no money: the shop decides.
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
        private readonly ShopNoticeInterface $notice,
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
        try {
            $this->store->closeOrdered(self::BATCH);
        } catch (\Throwable $error) {
            // Only tidying: the carts are looked at all the same.
            $this->logger->error('Shubo_StripeCompanion: carts that were ordered from could not be closed', ['error' => $error::class]);
        }
        foreach ($this->store->due($now, self::BATCH) as $cart) {
            try {
                $this->look($cart, $now);
            } catch (\Throwable $error) {
                $this->tryAgain($cart, $error, $now + time() - $began);
            }
        }
        foreach ($this->store->giveUp($now, self::BATCH) as $cartId) {
            $this->logger->error(
                'Shubo_StripeCompanion: a cart without an order was never settled and is left; look for its payment in Stripe',
                ['cart' => $cartId]
            );
        }
    }

    /**
     * One look, and the one rule of the count: a look whose search failed adds one, whatever else goes wrong in it; any
     * other sets it to 0. (A touch of the cart does too: the store counts from there.)
     */
    private function look(CartWithoutOrder $cart, int $now): void
    {
        $money = null;
        try {
            $money = $this->payments->ofCart($cart, $now);
        } finally {
            $failed = $money?->searchError === null ? 0 : $cart->failedSearches + 1;
            $this->store->looked($cart, $failed);
        }
        $this->outage($cart, $money, $failed);
        $goneKey = $money->goneKey();
        $this->store->goneSince($cart, $goneKey, $now);
        // Whatever the search says, and whatever else the cart has: this one can be looked for only under the old keys.
        if ($goneKey !== '' && $goneKey !== $cart->goneSaid) {
            $this->notice->paymentGone($cart);
            $this->store->goneIsSaid($cart, $goneKey);
        }
        $this->settle($cart, $money, $now);
    }

    private function settle(CartWithoutOrder $cart, CartMoney $money, int $now): void
    {
        $payment = $money->payment;
        if ($money->inWork) {
            throw new \RuntimeException('Stripe is still working on the payment');
        }
        $told = $cart->told && $payment !== null && $cart->paymentId === $payment->id;
        // Money that is there is told of all the same; told before, the search is what this look was for.
        if ($money->searchError !== null && ($payment === null || $told)) {
            throw new SearchFailed('Stripe\'s search did not answer', 0, $money->searchError);
        }
        if ($payment === null) {
            // Stripe's search can be behind: nothing found is believed only an hour after the cart was touched.
            if ($cart->paymentId === null && $now - $cart->touchedAt < self::SEARCH_SECONDS) {
                $this->store->retryAt($cart, $cart->attempts, $now + LostPaymentStore::QUIET_SECONDS);
                return;
            }
            if ($money->gone !== []) {
                $this->store->close($cart, 'gone');
                return;
            }
            // One found before was given back meanwhile: the shop was quicker than the e-mail.
            $this->store->close($cart, $cart->paymentId === null ? 'none' : 'returned');
            return;
        }
        // The cart can be old and the payment new: a second attempt need not touch the cart, and its order may be on its way.
        $quietAt = $payment->createdAt + LostPaymentStore::QUIET_SECONDS;
        if ($now < $quietAt) {
            $this->store->retryAt($cart, $cart->attempts, $quietAt);
            return;
        }
        // The second look, after Stripe's answer and right before the e-mail.
        if ($this->store->hasOrder($cart)) {
            $this->store->close($cart, 'ordered');
            return;
        }
        if ($told) {
            $this->store->close($cart, 'told');
            return;
        }
        $this->store->found($cart, $payment);
        if (!$cart->shopKnowsOf($payment)) {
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

    /** The shop hears of an outage of the search once, whatever becomes of the carts that met it. */
    private function outage(CartWithoutOrder $cart, CartMoney $money, int $failed): void
    {
        $said = $this->store->outageSaid($cart->storeId);
        if ($said && $money->searchAnswered) {
            $this->store->outageIsOver($cart->storeId);
        } elseif (!$said && $failed >= CartWithoutOrder::KEEPS_FAILING) {
            $this->notice->searchKeepsFailing($cart);
            $this->store->outageIsSaid($cart->storeId);
        }
    }

    private function tryAgain(CartWithoutOrder $cart, \Throwable $error, int $now): void
    {
        $attempts = $cart->attempts + 1;
        // The class alone: Stripe's messages name payment and account IDs, a mail server's an address.
        $context = ['cart' => $cart->id, 'attempts' => $attempts, 'error' => $error::class];
        // One error for a cart, and warnings after it: the last word is given with its giving up.
        $this->logger->log(
            $attempts === 1 ? LogLevel::ERROR : LogLevel::WARNING,
            'Shubo_StripeCompanion: a cart without an order is looked at again later',
            $context
        );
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
