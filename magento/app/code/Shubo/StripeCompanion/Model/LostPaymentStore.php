<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Select;
use Magento\Framework\FlagManager;

/**
 * Reads the carts from Magento's own tables; nothing is hooked into a placement.
 */
class LostPaymentStore implements LostPaymentStoreInterface
{
    /** A placement ends within a minute or so: after this long, no order is on its way. */
    public const QUIET_SECONDS = 900;
    /** Older ones are left: a shop that installs this is not told of its past. */
    private const MAX_AGE_SECONDS = 30 * 86400;
    private const TABLE = 'shubo_stripe_lost_payment';
    private const OUTAGE_FLAG = 'shubo_stripe_search_outage_';

    public function __construct(
        private readonly ResourceConnection $resource,
        private readonly FlagManager $flags
    ) {
    }

    public function due(int $now, int $limit): array
    {
        $connection = $this->resource->getConnection();
        $stores = $connection->fetchCol(
            $connection->select()->from($this->resource->getTableName('store'), ['store_id'])
        );
        $select = $this->carts()
            // With the store, Magento's own index on (store_id, updated_at) serves the two limits below.
            ->where('q.store_id IN (?)', $stores)
            ->where('q.updated_at <= ?', gmdate('Y-m-d H:i:s', $now - self::QUIET_SECONDS))
            ->where('q.updated_at > ?', gmdate('Y-m-d H:i:s', $now - self::MAX_AGE_SECONDS))
            // A cart left open can be paid from again: it is looked at anew once it was touched.
            ->where('l.outcome IS NULL OR UNIX_TIMESTAMP(q.updated_at) > l.seen_at')
            // A wait that was set before the cart was touched is over: what failed then was about another try.
            ->where('l.next_attempt_at IS NULL OR l.counted_at <> UNIX_TIMESTAMP(q.updated_at) OR l.next_attempt_at <= ?', $now)
            ->order('q.entity_id ASC')
            ->limit($limit);
        return array_map($this->cart(...), array_values($this->resource->getConnection()->fetchAll($select)));
    }

    public function find(int $cartId): ?CartWithoutOrder
    {
        $row = $this->resource->getConnection()->fetchRow($this->carts()->where('q.entity_id = ?', $cartId));
        return $row ? $this->cart($row) : null;
    }

    public function hasOrder(CartWithoutOrder $cart): bool
    {
        $connection = $this->resource->getConnection();
        $select = $connection->select()
            ->from($this->resource->getTableName('sales_order'), ['entity_id'])
            ->where(
                $connection->quoteInto('quote_id = ?', $cart->id)
                . ' OR ' . $connection->quoteInto('increment_id = ?', $cart->orderNumber)
            )
            ->limit(1);
        return $connection->fetchOne($select) !== false;
    }

    public function found(CartWithoutOrder $cart, LostPayment $payment): void
    {
        // Another payment than the one the shop was told of is told anew.
        $this->write($cart, [
            'payment_id' => $payment->id,
            'outcome' => null,
        ] + ($cart->paymentId === $payment->id ? [] : ['shop_told_at' => null]));
    }

    public function shopTold(CartWithoutOrder $cart, int $at): void
    {
        $this->write($cart, ['shop_told_at' => $at]);
    }

    public function close(CartWithoutOrder $cart, string $outcome): void
    {
        $this->write($cart, ['outcome' => $outcome, 'seen_at' => $cart->touchedAt]);
    }

    public function looked(CartWithoutOrder $cart, int $failedSearches): void
    {
        $this->write($cart, [
            'failed_searches' => $failedSearches,
            // Read as 0 when the cart was touched since they were counted, and so written.
            'attempts' => $cart->attempts,
            'counted_at' => $cart->touchedAt,
        ]);
    }

    public function retryAt(CartWithoutOrder $cart, int $attempts, int $at): void
    {
        $this->write($cart, ['attempts' => $attempts, 'next_attempt_at' => $at]);
    }

    public function goneSince(CartWithoutOrder $cart, string $goneKey, int $now): ?int
    {
        if ($cart->goneKey === $goneKey) {
            return $goneKey === '' ? null : $cart->goneAt;
        }
        $this->write($cart, ['gone_key' => $goneKey, 'gone_at' => $goneKey === '' ? 0 : $now]);
        return $goneKey === '' ? null : $now;
    }

    public function goneIsSaid(CartWithoutOrder $cart, string $goneKey): void
    {
        $this->write($cart, ['gone_said' => $goneKey]);
    }

    public function lookAgain(CartWithoutOrder $cart): void
    {
        $this->write($cart, ['seen_at' => 0, 'attempts' => 0, 'next_attempt_at' => 0]);
    }

    public function outageSaid(int $storeId): bool
    {
        return $this->flags->getFlagData(self::OUTAGE_FLAG . $storeId) !== null;
    }

    public function outageIsSaid(int $storeId): void
    {
        $this->flags->saveFlag(self::OUTAGE_FLAG . $storeId, true);
    }

    public function outageIsOver(int $storeId): void
    {
        $this->flags->deleteFlag(self::OUTAGE_FLAG . $storeId);
    }

    public function closeOrdered(int $limit): void
    {
        $connection = $this->resource->getConnection();
        $table = $this->resource->getTableName(self::TABLE);
        $orders = $this->resource->getTableName('sales_order');
        // By the cart or by the number, as carts() leaves them out.
        $ids = $connection->fetchCol(
            $connection->select()
                ->distinct()
                ->from(['l' => $table], ['quote_id'])
                ->joinLeft(['q' => $this->resource->getTableName('quote')], 'q.entity_id = l.quote_id', [])
                ->joinLeft(['o' => $orders], 'o.quote_id = l.quote_id', [])
                ->joinLeft(['n' => $orders], 'n.increment_id = q.reserved_order_id', [])
                ->where('l.outcome IS NULL')
                ->where('l.payment_id IS NULL OR l.shop_told_at IS NOT NULL')
                ->where('o.entity_id IS NOT NULL OR n.entity_id IS NOT NULL')
                ->limit($limit)
        );
        if ($ids !== []) {
            $connection->update($table, ['outcome' => 'ordered'], ['quote_id IN (?)' => $ids]);
        }
    }

    public function giveUp(int $now, int $limit): array
    {
        $connection = $this->resource->getConnection();
        $table = $this->resource->getTableName(self::TABLE);
        $ids = array_map('intval', $connection->fetchCol(
            $connection->select()
                ->from(['l' => $table], ['quote_id'])
                ->joinLeft(['q' => $this->resource->getTableName('quote')], 'q.entity_id = l.quote_id', [])
                ->where('l.outcome IS NULL')
                ->where(
                    'q.entity_id IS NULL OR q.updated_at <= ?',
                    gmdate('Y-m-d H:i:s', $now - self::MAX_AGE_SECONDS)
                )
                ->limit($limit)
        ));
        if ($ids !== []) {
            $connection->update($table, ['outcome' => 'given_up', 'seen_at' => $now], ['quote_id IN (?)' => $ids]);
        }
        return $ids;
    }

    /** The carts with Stripe's method, an order number and no order row, by the cart or by the number. */
    private function carts(): Select
    {
        $table = fn (string $name): string => $this->resource->getTableName($name);
        return $this->resource->getConnection()->select()
            ->from(['q' => $table('quote')], ['entity_id', 'reserved_order_id', 'store_id', 'created_at', 'updated_at', 'is_active'])
            ->join(['p' => $table('quote_payment')], 'p.quote_id = q.entity_id', [])
            ->joinLeft(['o' => $table('sales_order')], 'o.quote_id = q.entity_id', [])
            ->joinLeft(['n' => $table('sales_order')], 'n.increment_id = q.reserved_order_id', [])
            ->joinLeft(
                ['l' => $table(self::TABLE)],
                'l.quote_id = q.entity_id',
                ['attempts', 'payment_id', 'shop_told_at', 'outcome', 'failed_searches', 'counted_at', 'seen_at', 'gone_key', 'gone_at', 'gone_said']
            )
            ->where('p.method = ?', CancellationStore::METHOD)
            // Kept on the cart before the charge, also when the process dies after it (run 51363845595).
            ->where("q.reserved_order_id IS NOT NULL AND q.reserved_order_id <> ''")
            ->where('o.entity_id IS NULL')
            ->where('n.entity_id IS NULL');
    }

    /** @param array<string, mixed> $row */
    private function cart(array $row): CartWithoutOrder
    {
        $touchedAt = (int) strtotime((string) $row['updated_at'] . ' UTC');
        // Looks from before the cart was last touched say nothing of what was tried from it since.
        $counts = (int) ($row['counted_at'] ?? 0) === $touchedAt;
        return new CartWithoutOrder(
            (int) $row['entity_id'],
            (string) $row['reserved_order_id'],
            (int) $row['store_id'],
            $counts ? (int) $row['attempts'] : 0,
            $row['payment_id'] ?? null,
            ($row['shop_told_at'] ?? null) !== null,
            // Magento's connection runs in UTC.
            (int) strtotime((string) $row['created_at'] . ' UTC'),
            $touchedAt,
            (bool) $row['is_active'],
            ($row['outcome'] ?? null) === 'told',
            $counts ? (int) $row['failed_searches'] : 0,
            (string) ($row['gone_said'] ?? ''),
            ($row['outcome'] ?? null) !== null && (int) $row['seen_at'] >= $touchedAt,
            (string) ($row['gone_key'] ?? ''),
            (int) ($row['gone_at'] ?? 0)
        );
    }

    /** @param array<string, int|string|null> $values */
    private function write(CartWithoutOrder $cart, array $values): void
    {
        $this->resource->getConnection()->insertOnDuplicate(
            $this->resource->getTableName(self::TABLE),
            ['quote_id' => $cart->id] + $values,
            array_keys($values)
        );
    }
}
