<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

/**
 * The closed carts without an order, and what was found and told of each.
 */
interface LostPaymentStoreInterface
{
    /**
     * Those to look at now: closed with Stripe's method and an order number, untouched for a while, no order at all.
     *
     * @return list<ClosedCart>
     */
    public function due(int $now, int $limit): array;

    /** One cart, whatever its age: null when it is open, not Stripe's, or has an order. */
    public function find(int $cartId): ?ClosedCart;

    /** Whether Magento has any order of the cart, by the cart or by the number, whatever its state. */
    public function hasOrder(ClosedCart $cart): bool;

    /** A payment was found: kept before anyone is told, so that each is told once. */
    public function found(ClosedCart $cart, LostPayment $payment): void;

    public function shopTold(ClosedCart $cart, int $at): void;

    /** Nothing more to do: `told`, `ordered` (Magento has an order after all), `none` or `returned`. */
    public function close(ClosedCart $cart, string $outcome): void;

    public function retryAt(ClosedCart $cart, int $attempts, int $at): void;
}
