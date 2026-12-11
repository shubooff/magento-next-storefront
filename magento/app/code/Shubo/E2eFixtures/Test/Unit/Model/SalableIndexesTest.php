<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Unit\Model;

use Magento\Framework\Indexer\ConfigInterface;
use Magento\Framework\Indexer\IndexerInterface;
use Magento\Framework\Indexer\IndexerRegistry;
use PHPUnit\Framework\TestCase;
use Shubo\E2eFixtures\Model\SalableIndexes;

class SalableIndexesTest extends TestCase
{
    /** @var string[] */
    private array $rebuilt = [];

    /** @param array<string, array{scheduled: bool, status: string}> $indexers */
    private function indexes(array $indexers): SalableIndexes
    {
        $registry = $this->createStub(IndexerRegistry::class);
        $registry->method('get')->willReturnCallback(function (string $id) use ($indexers): IndexerInterface {
            $indexer = $this->createStub(IndexerInterface::class);
            $indexer->method('isScheduled')->willReturn($indexers[$id]['scheduled']);
            $indexer->method('getStatus')->willReturn($indexers[$id]['status']);
            $indexer->method('reindexAll')->willReturnCallback(function () use ($id): void {
                $this->rebuilt[] = $id;
            });
            return $indexer;
        });
        $config = $this->createStub(ConfigInterface::class);
        $config->method('getIndexers')->willReturn(array_map(fn (): array => [], $indexers));
        return new SalableIndexes($registry, $config);
    }

    public function testRebuildsTheScheduledIndexersBeforeTheCarts(): void
    {
        $result = $this->indexes([
            'cataloginventory_stock' => ['scheduled' => true, 'status' => 'valid'],
            'inventory' => ['scheduled' => true, 'status' => 'valid'],
            'catalog_product_price' => ['scheduled' => true, 'status' => 'valid'],
        ])->refresh();
        $this->assertSame(['cataloginventory_stock', 'inventory', 'catalog_product_price'], $result);
        $this->assertSame($result, $this->rebuilt);
    }

    public function testLeavesAValidIndexerUpdatedOnSaveAndRebuildsAnInvalidOne(): void
    {
        $result = $this->indexes([
            'cataloginventory_stock' => ['scheduled' => false, 'status' => 'valid'],
            'inventory' => ['scheduled' => false, 'status' => 'valid'],
            'catalog_product_price' => ['scheduled' => false, 'status' => 'invalid'],
        ])->refresh();
        $this->assertSame(['catalog_product_price'], $result);
    }

    public function testSkipsAnIndexerTheStoreDoesNotDeclare(): void
    {
        $result = $this->indexes([
            'cataloginventory_stock' => ['scheduled' => true, 'status' => 'valid'],
            'catalog_product_price' => ['scheduled' => true, 'status' => 'valid'],
        ])->refresh();
        $this->assertSame(['cataloginventory_stock', 'catalog_product_price'], $result);
    }
}
