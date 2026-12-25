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

    public function retryAt(CartWithoutOrder $cart, int $attempts, int $at): void;

    /** Has the job look at a settled cart again, though nobody touched it. What was told of it is kept. */
    public function lookAgain(CartWithoutOrder $cart): void;

    /** How often in a row Stripe's search gave no answer about the cart, as it was last touched; 0 once it answers. */
    public function searchesFailed(CartWithoutOrder $cart, int $times): void;

    /** The shop heard, by this cart, that the search keeps failing. */
    public function searchTold(CartWithoutOrder $cart, int $at): void;

    /** Whether the shop has heard of it by a cart that still waits for the search. */
    public function shopKnowsOfSearch(int $now): bool;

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
