<?php
declare(strict_types=1);

namespace Shubo\E2eFixtures\Test\Unit\Model;

use Magento\CatalogRule\Model\Indexer\Rule\RuleProductProcessor;
use Magento\Framework\Indexer\IndexerInterface;
use PHPUnit\Framework\TestCase;
use Shubo\E2eFixtures\Model\CatalogRulePrices;

class CatalogRulePricesTest extends TestCase
{
    public function testMarksTheRuleIndexInvalidAsTheDailyJobDoesAndRebuildsNothing(): void
    {
        $indexer = $this->createMock(IndexerInterface::class);
        $indexer->expects($this->never())->method('reindexAll');
        $indexer->method('getStatus')->willReturn('invalid');
        $processor = $this->createMock(RuleProductProcessor::class);
        $processor->expects($this->once())->method('markIndexerAsInvalid');
        $processor->method('getIndexer')->willReturn($indexer);

        $this->assertSame('invalid', (new CatalogRulePrices($processor))->invalidate());
    }

    public function testStatusIsTheRuleIndexersOwn(): void
    {
        $indexer = $this->createStub(IndexerInterface::class);
        $indexer->method('getStatus')->willReturn('valid');
        $processor = $this->createMock(RuleProductProcessor::class);
        $processor->expects($this->never())->method('markIndexerAsInvalid');
        $processor->method('getIndexer')->willReturn($indexer);

        $this->assertSame('valid', (new CatalogRulePrices($processor))->status());
    }
}
