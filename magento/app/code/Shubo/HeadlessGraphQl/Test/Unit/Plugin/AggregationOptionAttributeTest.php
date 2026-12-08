<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Unit\Plugin;

use Magento\CatalogGraphQl\Model\Resolver\Aggregations;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Plugin\AggregationOptionAttribute;

class AggregationOptionAttributeTest extends TestCase
{
    public function testEachOptionLearnsItsFacetsAttributeCode(): void
    {
        $result = (new AggregationOptionAttribute())->afterResolve(
            $this->createStub(Aggregations::class),
            [
                'color_bucket' => [
                    'attribute_code' => 'color',
                    'label' => 'Colour',
                    'options' => [['label' => 'Black', 'value' => '4', 'count' => 2]],
                ],
                'price_bucket' => [
                    'attribute_code' => 'price',
                    'options' => [['label' => '10-20', 'value' => '10_20', 'count' => 1]],
                ],
            ],
        );
        $this->assertSame('color', $result['color_bucket']['options'][0]['attribute_code']);
        $this->assertSame('Black', $result['color_bucket']['options'][0]['label']);
        $this->assertSame('price', $result['price_bucket']['options'][0]['attribute_code']);
    }

    public function testLeavesAnythingElseAsItIs(): void
    {
        $plugin = new AggregationOptionAttribute();
        $subject = $this->createStub(Aggregations::class);
        $this->assertNull($plugin->afterResolve($subject, null));
        $this->assertSame([], $plugin->afterResolve($subject, []));
        $this->assertSame([['label' => 'x']], $plugin->afterResolve($subject, [['label' => 'x']]));
    }
}
