<?php
declare(strict_types=1);

namespace Shubo\NextCache\Model\ResourceModel;

use Magento\Framework\App\ResourceConnection;
use Magento\Framework\DB\Adapter\AdapterInterface;

/**
 * The outbox tables (spec 08, section 4.2).
 */
class Outbox
{
    public const PENDING = 'shubo_nextcache_pending';
    public const TARGET_TAG = 'shubo_nextcache_target_tag';
    public const TARGET_STATE = 'shubo_nextcache_target_state';

    public function __construct(private readonly ResourceConnection $resource)
    {
    }

    /**
     * One multi-row upsert, rows sorted so concurrent writers lock in the same order. Inside an open
     * transaction the rows become visible at its commit.
     *
     * @param array<string, bool> $tags tag => immediate
     */
    public function writePending(array $tags, int $nowMs): void
    {
        if ($tags === []) {
            return;
        }
        ksort($tags, SORT_STRING);
        $rows = [];
        foreach ($tags as $tag => $immediate) {
            $rows[] = ['tag' => (string) $tag, 'immediate' => $immediate ? 1 : 0, 'first_seen_ms' => $nowMs, 'last_seen_ms' => $nowMs];
        }
        $this->connection()->insertOnDuplicate($this->table(self::PENDING), $rows, [
            'last_seen_ms',
            'immediate' => new \Zend_Db_Expr('GREATEST(`immediate`, VALUES(`immediate`))'),
        ]);
    }

    /**
     * Moves pending tags first seen at or before $cutoffMs into every given target's set, then deletes
     * exactly the pending rows it read (a row seen again meanwhile stays for the next tick).
     *
     * @param string[] $targetCodes
     * @return int rows moved
     */
    public function fanOut(int $cutoffMs, array $targetCodes, int $limit = 5000): int
    {
        $connection = $this->connection();
        $pending = $this->table(self::PENDING);
        $rows = $connection->fetchAll(
            $connection->select()->from($pending, ['tag', 'immediate', 'last_seen_ms'])
                ->where('first_seen_ms <= ?', $cutoffMs)
                ->order('tag')
                ->limit($limit)
        );
        if ($rows === []) {
            return 0;
        }
        $connection->beginTransaction();
        try {
            if ($targetCodes !== []) {
                $targetRows = [];
                foreach ($targetCodes as $code) {
                    foreach ($rows as $row) {
                        $targetRows[] = [
                            'target_code' => $code,
                            'tag' => $row['tag'],
                            'immediate' => (int) $row['immediate'],
                            'queued_ms' => (int) $row['last_seen_ms'],
                        ];
                    }
                }
                foreach (array_chunk($targetRows, 1000) as $chunk) {
                    $connection->insertOnDuplicate($this->table(self::TARGET_TAG), $chunk, [
                        'queued_ms' => new \Zend_Db_Expr('GREATEST(`queued_ms`, VALUES(`queued_ms`))'),
                        'immediate' => new \Zend_Db_Expr('GREATEST(`immediate`, VALUES(`immediate`))'),
                    ]);
                }
            }
            foreach (array_chunk($rows, 500) as $chunk) {
                $connection->delete($pending, $this->rowMatch($connection, $chunk, 'last_seen_ms'));
            }
            $connection->commit();
        } catch (\Throwable $e) {
            $connection->rollBack();
            throw $e;
        }
        return count($rows);
    }

    /**
     * @return array<int, array{tag: string, immediate: bool, queued_ms: int}>
     */
    public function targetSet(string $targetCode): array
    {
        $connection = $this->connection();
        $rows = $connection->fetchAll(
            $connection->select()->from($this->table(self::TARGET_TAG), ['tag', 'immediate', 'queued_ms'])
                ->where('target_code = ?', $targetCode)
        );
        return array_map(static fn (array $r): array => [
            'tag' => (string) $r['tag'],
            'immediate' => (bool) $r['immediate'],
            'queued_ms' => (int) $r['queued_ms'],
        ], $rows);
    }

    /**
     * Deletes exactly the rows a successful request carried; a tag queued again since keeps its row.
     *
     * @param array<int, array{tag: string, queued_ms: int}> $rows
     */
    public function deleteSent(string $targetCode, array $rows): void
    {
        $connection = $this->connection();
        foreach (array_chunk($rows, 500) as $chunk) {
            $where = $this->rowMatch($connection, $chunk, 'queued_ms');
            $connection->delete(
                $this->table(self::TARGET_TAG),
                $connection->quoteInto('target_code = ?', $targetCode) . ' AND (' . $where . ')'
            );
        }
    }

    /** Replaces a target's set with the flush-all marker (a target given up on). */
    public function replaceWithFlushAll(string $targetCode, int $nowMs): void
    {
        $connection = $this->connection();
        $table = $this->table(self::TARGET_TAG);
        $connection->beginTransaction();
        try {
            $connection->delete($table, ['target_code = ?' => $targetCode]);
            $connection->insert($table, ['target_code' => $targetCode, 'tag' => '*', 'immediate' => 0, 'queued_ms' => $nowMs]);
            $connection->commit();
        } catch (\Throwable $e) {
            $connection->rollBack();
            throw $e;
        }
    }

    /** @return array<string, mixed>|null */
    public function state(string $targetCode): ?array
    {
        $connection = $this->connection();
        $row = $connection->fetchRow(
            $connection->select()->from($this->table(self::TARGET_STATE))->where('target_code = ?', $targetCode)
        );
        return $row ?: null;
    }

    /** @param array<string, mixed> $state */
    public function saveState(string $targetCode, array $state): void
    {
        $state['target_code'] = $targetCode;
        $this->connection()->insertOnDuplicate($this->table(self::TARGET_STATE), [$state], array_keys($state));
    }

    public function pendingCount(): int
    {
        $connection = $this->connection();
        return (int) $connection->fetchOne($connection->select()->from($this->table(self::PENDING), ['COUNT(*)']));
    }

    public function targetCount(string $targetCode): int
    {
        $connection = $this->connection();
        return (int) $connection->fetchOne(
            $connection->select()->from($this->table(self::TARGET_TAG), ['COUNT(*)'])->where('target_code = ?', $targetCode)
        );
    }

    /**
     * @param int[] $ids
     * @return array<int, string>
     */
    public function skus(array $ids): array
    {
        if ($ids === []) {
            return [];
        }
        $connection = $this->connection();
        $pairs = $connection->fetchPairs(
            $connection->select()->from($this->table('catalog_product_entity'), ['entity_id', 'sku'])
                ->where('entity_id IN (?)', array_values(array_unique($ids)))
        );
        $skus = [];
        foreach ($pairs as $id => $sku) {
            $skus[(int) $id] = (string) $sku;
        }
        return $skus;
    }

    /** @param array<int, array<string, mixed>> $rows */
    private function rowMatch(AdapterInterface $connection, array $rows, string $timeColumn): string
    {
        $conditions = [];
        foreach ($rows as $row) {
            $conditions[] = '(' . $connection->quoteInto('tag = ?', (string) $row['tag'])
                . ' AND ' . $connection->quoteInto($timeColumn . ' = ?', (int) ($row[$timeColumn] ?? $row['queued_ms'])) . ')';
        }
        return implode(' OR ', $conditions);
    }

    private function connection(): AdapterInterface
    {
        return $this->resource->getConnection();
    }

    private function table(string $name): string
    {
        return $this->resource->getTableName($name);
    }
}
