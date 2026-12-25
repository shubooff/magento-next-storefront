<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * Money taken, or held, at Stripe for a cart Magento made no order of. The amount is in the currency's smallest unit,
 * as Stripe counts it.
 */
final class LostPayment
{
    /** How long after a charge its cart cannot be ordered from, unless the money goes back before. */
    public const BLOCK_SECONDS = 7 * 86400;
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
     * The one of a cart's payments that Stripe has the money of: taken or held, not given back whole, and charged
     * last.
     *
     * @param list<object> $intents Stripe's payment intents, `latest_charge` expanded
     * @param int $since money charged before it is left out
     * @throws \RuntimeException when there is none yet, but Stripe is still working on one
     */
    public static function among(array $intents, int $since = 0): ?self
    {
        $found = [];
        foreach ($intents as $intent) {
            $charge = is_object($intent->latest_charge ?? null) ? $intent->latest_charge : null;
            if (!in_array($intent->status, ['succeeded', 'requires_capture'], true) || ($charge->refunded ?? false)) {
                continue;
            }
            $one = new self(
                (string) $intent->id,
                $intent->status === 'requires_capture',
                (int) $intent->amount,
                strtoupper((string) $intent->currency),
                (int) ($charge->created ?? $intent->created),
                (bool) $intent->livemode
            );
            if ($one->createdAt >= $since) {
                $found[] = $one;
            }
        }
        if ($found !== []) {
            // By the charge, from which the quiet time and the block are counted, not by the payment's creation.
            usort($found, static fn (self $one, self $other): int => $other->createdAt <=> $one->createdAt);
            return $found[0];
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
