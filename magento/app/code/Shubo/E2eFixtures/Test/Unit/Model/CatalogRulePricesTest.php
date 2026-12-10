<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Unit\Model;

use Magento\CatalogRule\Model\Indexer\Rule\RuleProductProcessor;
use Magento\Framework\Indexer\Config\DependencyInfoProviderInterface;
use Magento\Framework\Indexer\IndexerInterface;
use Magento\Framework\Indexer\IndexerRegistry;
use PHPUnit\Framework\TestCase;
use Shubo\E2eFixtures\Model\CatalogRulePrices;

class CatalogRulePricesTest extends TestCase
{
    /** As Magento 2.4.9 declares them: the price index after the rule, the search index after the price index. */
    private const AFTER = [
        'catalogrule_rule' => ['catalog_product_price'],
        'catalogrule_product' => [],
        'catalog_product_price' => ['catalogsearch_fulltext'],
        'catalogsearch_fulltext' => [],
    ];

    /** @param array<string, string> $statuses */
    private function prices(array $statuses, bool $expectInvalidate = false): CatalogRulePrices
    {
        $processor = $this->createMock(RuleProductProcessor::class);
        $processor->expects($expectInvalidate ? $this->once() : $this->never())->method('markIndexerAsInvalid');
        $registry = $this->createStub(IndexerRegistry::class);
        $registry->method('get')->willReturnCallback(function (string $id) use ($statuses): IndexerInterface {
            $indexer = $this->createStub(IndexerInterface::class);
            $indexer->method('getStatus')->willReturn($statuses[$id]);
            $indexer->method('reindexAll')->willThrowException(new \LogicException('never rebuilt here'));
            return $indexer;
        });
        $dependencies = $this->createStub(DependencyInfoProviderInterface::class);
        $dependencies->method('getIndexerIdsToRunAfter')->willReturnCallback(fn (string $id) => self::AFTER[$id]);
        return new CatalogRulePrices($processor, $registry, $dependencies);
    }

    private const ALL_VALID = [
        'catalogrule_rule' => 'valid',
        'catalogrule_product' => 'valid',
        'catalog_product_price' => 'valid',
        'catalogsearch_fulltext' => 'valid',
    ];

    public function testWatchesTheRuleIndexesAndEveryDependentOnce(): void
    {
        $this->assertSame(
            ['catalogrule_rule', 'catalogrule_product', 'catalog_product_price', 'catalogsearch_fulltext'],
            $this->prices(self::ALL_VALID)->watched()
        );
    }

    public function testMarksTheRuleIndexInvalidAsTheDailyJobDoesAndRebuildsNothing(): void
    {
        $statuses = ['catalogrule_rule' => 'invalid'] + self::ALL_VALID;
        $this->assertSame('invalid', $this->prices($statuses, true)->invalidate());
    }

    public function testValidOnlyOnceTheDependentsAreValidToo(): void
    {
        $this->assertSame('valid', $this->prices(self::ALL_VALID)->status());
        $this->assertSame(
            'invalid',
            $this->prices(['catalogsearch_fulltext' => 'invalid'] + self::ALL_VALID)->status()
        );
        $this->assertSame(
            'working',
            $this->prices(['catalog_product_price' => 'working'] + self::ALL_VALID)->status()
        );
    }
}
