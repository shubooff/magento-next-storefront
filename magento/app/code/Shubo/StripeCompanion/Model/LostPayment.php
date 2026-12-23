<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * Money taken, or held, at Stripe for a cart Magento made no order of. The amount is in the currency's smallest unit,
 * as Stripe counts it.
 */
final class LostPayment
{
    private const ZERO_DECIMAL = [
        'BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'VND', 'VUV', 'XAF', 'XOF', 'XPF',
    ];
    private const THREE_DECIMAL = ['BHD', 'JOD', 'KWD', 'OMR', 'TND'];

    public function __construct(
        public readonly string $id,
        public readonly bool $held,
        public readonly int $amount,
        public readonly string $currency,
        public readonly int $createdAt,
        public readonly bool $live
    ) {
    }

    /**
     * The one of a cart's payments that Stripe has the money of: taken before held, the newest first, and not given back
     * whole.
     *
     * @param list<object> $intents Stripe's payment intents, `latest_charge` expanded
     * @throws \RuntimeException when there is none yet, but Stripe is still working on one
     */
    public static function among(array $intents): ?self
    {
        usort($intents, static fn (object $one, object $other): int => $other->created <=> $one->created);
        foreach (['succeeded' => false, 'requires_capture' => true] as $status => $held) {
            foreach ($intents as $intent) {
                $charge = is_object($intent->latest_charge ?? null) ? $intent->latest_charge : null;
                if ($intent->status !== $status || ($charge->refunded ?? false)) {
                    continue;
                }
                return new self(
                    (string) $intent->id,
                    $held,
                    (int) $intent->amount,
                    strtoupper((string) $intent->currency),
                    (int) ($charge->created ?? $intent->created),
                    (bool) $intent->livemode
                );
            }
        }
        foreach ($intents as $intent) {
            if ($intent->status === 'processing') {
                throw new \RuntimeException('Stripe is still working on the payment');
            }
        }
        return null;
    }

    /** The amount as Magento writes amounts (https://docs.stripe.com/currencies). */
    public function value(): float
    {
        return match (true) {
            in_array($this->currency, self::ZERO_DECIMAL, true) => (float) $this->amount,
            in_array($this->currency, self::THREE_DECIMAL, true) => $this->amount / 1000,
            default => $this->amount / 100,
        };
    }

    /** The payment's page in Stripe's dashboard, which only the shop can open. */
    public function dashboardUrl(): string
    {
        return 'https://dashboard.stripe.com/' . ($this->live ? '' : 'test/') . 'payments/' . rawurlencode($this->id);
    }
}
