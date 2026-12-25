<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * What Stripe says of the payments of a cart without an order: by the rows Stripe's module keeps, and by Stripe's search,
 * which looks for one the module has lost its row of. Every row was read, or is gone: one that cannot be read is an exception.
 */
final class CartMoney
{
    /**
     * @param list<string> $gone
     */
    public function __construct(
        /** Taken or held, and not given back; charged longer than LostPayment::BLOCK_SECONDS ago only when none is newer. */
        public readonly ?LostPayment $payment = null,
        /** Stripe is working on one, and has no money charged within LostPayment::BLOCK_SECONDS. */
        public readonly bool $inWork = false,
        /** Known payments that no longer exist: the shop's keys are of another account or mode. Each may have been charged. */
        public readonly array $gone = [],
        /** The module has a row of the cart. */
        public readonly bool $hasRow = false,
        /** The search was asked, and answered. It is not asked when a row shows money charged within BLOCK_SECONDS. */
        public readonly bool $searchAnswered = false,
        /** The search was asked, and failed. */
        public readonly ?\Throwable $searchError = null
    ) {
    }

    /** Names the payments that are gone, so that another one is not taken for them; empty when there is none. */
    public function goneKey(): string
    {
        $ids = $this->gone;
        sort($ids);
        return $ids === [] ? '' : md5(implode(' ', $ids));
    }
}
