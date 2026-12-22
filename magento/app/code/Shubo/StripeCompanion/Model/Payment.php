<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * A payment intent as Stripe answers it: its ID, its status and its client secret. The secret lets its holder finish
 * the payment, so an object of this class is never logged.
 */
final class Payment
{
    private const OPEN = ['requires_payment_method', 'requires_confirmation', 'requires_action'];

    public function __construct(
        public readonly string $id,
        public readonly string $status,
        #[\SensitiveParameter] public readonly ?string $clientSecret = null
    ) {
    }

    /** Nothing is paid and the shopper can still pay. */
    public function isOpen(): bool
    {
        return in_array($this->status, self::OPEN, true);
    }

    public function isPaid(): bool
    {
        return $this->status === 'succeeded';
    }

    /** Authorised and not captured: Stripe's own module releases or captures it. */
    public function isHeld(): bool
    {
        return $this->status === 'requires_capture';
    }

    /** Stripe is still working on it: neither paid nor open for another try. */
    public function isProcessing(): bool
    {
        return $this->status === 'processing';
    }

    public function isCanceled(): bool
    {
        return $this->status === 'canceled';
    }
}
