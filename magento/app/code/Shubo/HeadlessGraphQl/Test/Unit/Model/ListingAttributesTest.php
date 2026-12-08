<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Model;

use Magento\Catalog\Model\ResourceModel\Product\CollectionFactory;
use Magento\Eav\Model\Config as EavConfig;
use Magento\Framework\App\Config\ScopeConfigInterface;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\ListingAttributes;

class ListingAttributesTest extends TestCase
{
    private function model(?string $configured): ListingAttributes
    {
        $config = $this->createStub(ScopeConfigInterface::class);
        $config->method('getValue')->willReturn($configured);
        return new ListingAttributes(
            $config,
            $this->createStub(EavConfig::class),
            $this->createStub(CollectionFactory::class),
        );
    }

    public function testReadsTheConfiguredCodesInTheirOrder(): void
    {
        $this->assertSame(['material', 'fit'], $this->model(' material , Fit ,material,')->codes(1));
    }

    public function testDropsWhatCannotBeAnAttributeCode(): void
    {
        $this->assertSame(['fit', 'a_1'], $this->model("fit,1abc,a-b,a b,a_1,'x'")->codes(1));
    }

    public function testAnEmptyListMeansNone(): void
    {
        $this->assertSame([], $this->model(null)->codes(1));
        $this->assertSame([], $this->model('')->codes(1));
    }

    public function testReadsAtMostTenCodes(): void
    {
        $codes = implode(',', array_map(static fn (int $n): string => "a$n", range(1, 12)));
        $this->assertCount(ListingAttributes::MAX_CODES, $this->model($codes)->codes(1));
    }

    public function testAskingForNoProductsReadsNothing(): void
    {
        $factory = $this->createMock(CollectionFactory::class);
        $factory->expects($this->never())->method('create');
        $config = $this->createStub(ScopeConfigInterface::class);
        $config->method('getValue')->willReturn('fit');
        $model = new ListingAttributes($config, $this->createStub(EavConfig::class), $factory);
        $this->assertSame([], $model->forProducts(1, []));
    }
}
