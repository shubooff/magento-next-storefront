<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Magento\Framework\App\Area;
use Magento\Framework\App\Config\ScopeConfigInterface;
use Magento\Framework\Mail\Template\TransportBuilder;
use Magento\Framework\Pricing\PriceCurrencyInterface;
use Magento\Framework\Stdlib\DateTime\TimezoneInterface;
use Magento\Quote\Api\CartRepositoryInterface;
use Magento\Quote\Model\Quote;
use Magento\Store\Model\ScopeInterface;
use Magento\Store\Model\StoreManagerInterface;

/**
 * Sends the two e-mails through Magento's own mail, in the store's language, look and time (the boards `Email-charged`
 * and `Email-charged-shop`). They hold what the boards show: never card data, a client secret or the cart's ID.
 */
class LostPaymentMail implements LostPaymentMailInterface
{
    private const TO_SHOP = 'shubo_stripe_lost_payment_shop';
    private const TO_SHOPPER = 'shubo_stripe_lost_payment_shopper';
    /** Magento's sender addresses until a shop sets its own: nobody reads them. */
    private const UNSET = '@example.com';

    public function __construct(
        private readonly TransportBuilder $transportBuilder,
        private readonly CartRepositoryInterface $carts,
        private readonly StoreManagerInterface $stores,
        private readonly ScopeConfigInterface $config,
        private readonly PriceCurrencyInterface $prices,
        private readonly TimezoneInterface $timezone
    ) {
    }

    public function toShop(ClosedCart $cart, LostPayment $payment): void
    {
        $address = trim((string) $this->setting('trans_email/ident_sales/email', $cart->storeId));
        // Magento drops an e-mail in silence while its e-mails are off: the page would say that the shop was told.
        $off = $this->config->isSetFlag('system/smtp/disable', ScopeInterface::SCOPE_STORE, $cart->storeId);
        if ($off || $address === '' || str_ends_with(strtolower($address), self::UNSET)) {
            throw new ShopNotReachable('No e-mail can reach the store\'s sales contact');
        }
        $quote = $this->quote($cart);
        $shopper = $quote->isVirtual() ? $quote->getBillingAddress() : $quote->getShippingAddress();
        $this->send(self::TO_SHOP, $cart, $payment, $address, [
            'dashboard_url' => $payment->dashboardUrl(),
            'shopper_name' => $quote->getBillingAddress()->getName(),
            'shopper_email' => $this->shopperEmail($quote),
            'shopper_phone' => (string) $quote->getBillingAddress()->getTelephone(),
            'shopper_address' => (string) $shopper->format('html'),
            'is_not_virtual' => !$quote->isVirtual(),
        ]);
    }

    public function toShopper(ClosedCart $cart, LostPayment $payment): void
    {
        $quote = $this->quote($cart);
        $address = $this->shopperEmail($quote);
        // Magento places no order without one.
        if ($address === '') {
            return;
        }
        $this->send(self::TO_SHOPPER, $cart, $payment, $address, []);
    }

    /** @param array<string, bool|string> $more */
    private function send(string $template, ClosedCart $cart, LostPayment $payment, string $to, array $more): void
    {
        $store = $this->stores->getStore($cart->storeId);
        $paidAt = $this->timezone->formatDateTime(
            new \DateTimeImmutable('@' . $payment->createdAt),
            \IntlDateFormatter::MEDIUM,
            \IntlDateFormatter::SHORT,
            (string) $this->setting('general/locale/code', $cart->storeId),
            (string) $this->setting('general/locale/timezone', $cart->storeId)
        );
        $this->transportBuilder
            ->setTemplateIdentifier($template)
            ->setTemplateOptions(['area' => Area::AREA_FRONTEND, 'store' => $cart->storeId])
            ->setTemplateVars([
                'store' => $store,
                'store_email' => (string) $this->setting('trans_email/ident_sales/email', $cart->storeId),
                'quote_id' => $cart->id,
                'held' => $payment->held,
                'amount' => $this->prices->format(
                    $payment->value(),
                    false,
                    PriceCurrencyInterface::DEFAULT_PRECISION,
                    $store,
                    $payment->currency
                ),
                'paid_at' => $paidAt,
            ] + $more)
            ->setFromByScope('sales', $cart->storeId)
            ->addTo($to)
            ->getTransport()
            ->sendMessage();
    }

    private function quote(ClosedCart $cart): Quote
    {
        $quote = $this->carts->get($cart->id);
        if (!$quote instanceof Quote) {
            throw new \RuntimeException('The cart cannot be read');
        }
        return $quote;
    }

    private function shopperEmail(Quote $quote): string
    {
        return trim((string) ($quote->getCustomerEmail() ?: $quote->getBillingAddress()->getEmail()));
    }

    private function setting(string $path, int $storeId): mixed
    {
        return $this->config->getValue($path, ScopeInterface::SCOPE_STORE, $storeId);
    }
}
