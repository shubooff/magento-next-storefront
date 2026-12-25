<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * The carts without an order, and what was found and told of each.
 */
interface LostPaymentStoreInterface
{
    /**
     * Those to look at now: Stripe's method, an order number, untouched for a while, no order at all, and not looked at
     * since they were last touched.
     *
     * @return list<CartWithoutOrder>
     */
    public function due(int $now, int $limit): array;

    /** One cart, whatever its age: null when no card order was tried from it, or it has one. */
    public function find(int $cartId): ?CartWithoutOrder;

    /** Whether Magento has any order of the cart, by the cart or by the number, whatever its state. */
    public function hasOrder(CartWithoutOrder $cart): bool;

    /** A payment was found: kept before anyone is told, so that each is told once. */
    public function found(CartWithoutOrder $cart, LostPayment $payment): void;

    public function shopTold(CartWithoutOrder $cart, int $at): void;

    /** Nothing more to do: `told`, `ordered` (Magento has an order after all), `none`, `returned`, or `gone`. */
    public function close(CartWithoutOrder $cart, string $outcome): void;

    /**
     * A look at the cart, and how many in a row up to it had a failed search. The one place that is written; it counts, as
     * the failed attempts do, only until the cart is touched again.
     */
    public function looked(CartWithoutOrder $cart, int $failedSearches): void;

    /** The next look, which holds only after `looked()`, and until the cart is touched. */
    public function retryAt(CartWithoutOrder $cart, int $attempts, int $at): void;

    /** Since which look these payments of the cart are gone (CartMoney::goneKey): `$now` at the first. Null when none is. */
    public function goneSince(CartWithoutOrder $cart, string $goneKey, int $now): ?int;

    /** The shop was told that these payments are gone. */
    public function goneIsSaid(CartWithoutOrder $cart, string $goneKey): void;

    /** Has the job look at a settled cart again, though nobody touched it. What was told of it is kept. */
    public function lookAgain(CartWithoutOrder $cart): void;

    /** Whether the shop has heard that Stripe's search keeps failing for a store view, whose keys can be its own. */
    public function outageSaid(int $storeId): bool;

    public function outageIsSaid(int $storeId): void;

    /** The search answered: another outage is said anew. */
    public function outageIsOver(int $storeId): void;

    /**
     * Ends the looking at carts that were ordered from meanwhile: they are due no more, and nothing else closes them. Not
     * those with a payment found that the shop was not told of: they end with giveUp(), and its error.
     */
    public function closeOrdered(int $limit): void;

    /**
     * Ends the looking at carts that are too old and were never settled, and names them.
     *
     * @return list<int> their IDs
     */
    public function giveUp(int $now, int $limit): array;
}
