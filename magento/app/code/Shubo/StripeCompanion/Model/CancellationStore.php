<?php
declare(strict_types=1);

namespace Shubo\StripeCompanion\Model;

use Magento\Framework\App\ResourceConnection;
use Magento\Sales\Model\Order;

/**
 * Reads the canceled orders from Magento's own tables, so nothing is hooked into a cancellation and nothing here can
 * stop one. An order is looked for while it was changed in the last 30 days.
 */
class CancellationStore implements CancellationStoreInterface
{
    public const METHOD = 'stripe_payments';
    private const TABLE = 'shubo_stripe_cancellation';
    private const LOOK_BACK = 30 * 86400;

    public function __construct(private readonly ResourceConnection $resource)
    {
    }

    public function due(int $now, int $limit): array
    {
        $connection = $this->resource->getConnection();
        $select = $connection->select()
            ->from(['o' => $this->resource->getTableName('sales_order')], ['entity_id', 'increment_id', 'store_id'])
            ->join(['p' => $this->resource->getTableName('sales_order_payment')], 'p.parent_id = o.entity_id', [])
            ->joinLeft(
                ['c' => $this->resource->getTableName(self::TABLE)],
                'c.order_id = o.entity_id',
                ['attempts']
            )
            ->where('o.state = ?', Order::STATE_CANCELED)
            ->where('p.method = ?', self::METHOD)
            // Magento's connection runs in UTC.
            ->where('o.updated_at >= ?', gmdate('Y-m-d H:i:s', $now - self::LOOK_BACK))
            ->where('c.outcome IS NULL')
            ->where('c.next_attempt_at IS NULL OR c.next_attempt_at <= ?', $now)
            ->order('o.entity_id ASC')
            ->limit($limit);
        return array_map(
            static fn (array $row): CanceledOrder => new CanceledOrder(
                (int) $row['entity_id'],
                (string) $row['increment_id'],
                (int) $row['store_id'],
                (int) ($row['attempts'] ?? 0)
            ),
            array_values($connection->fetchAll($select))
        );
    }

    public function isStillCanceled(int $orderId): bool
    {
        $connection = $this->resource->getConnection();
        $state = $connection->fetchOne(
            $connection->select()
                ->from($this->resource->getTableName('sales_order'), ['state'])
                ->where('entity_id = ?', $orderId)
        );
        return $state === Order::STATE_CANCELED;
    }

    public function close(int $orderId, string $outcome): void
    {
        $this->write(['order_id' => $orderId, 'outcome' => $outcome], ['outcome']);
    }

    public function retryAt(int $orderId, int $attempts, int $at): void
    {
        $this->write(
            ['order_id' => $orderId, 'attempts' => $attempts, 'next_attempt_at' => $at],
            ['attempts', 'next_attempt_at']
        );
    }

    /**
     * @param array<string, int|string> $row
     * @param list<string> $update
     */
    private function write(array $row, array $update): void
    {
        $this->resource->getConnection()
            ->insertOnDuplicate($this->resource->getTableName(self::TABLE), $row, $update);
    }
}
