<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Integration;

use Magento\Catalog\Api\ProductAttributeRepositoryInterface;
use Magento\Framework\App\ResourceConnection;
use Magento\Framework\GraphQl\Config\Element\Field;
use Magento\Framework\GraphQl\Query\Resolver\BatchRequestItemInterface;
use Magento\Framework\GraphQl\Query\Resolver\ContextInterface;
use Magento\Framework\GraphQl\Schema\Type\ResolveInfo;
use Magento\TestFramework\Fixture\AppArea;
use Magento\TestFramework\Fixture\DataFixture;
use Magento\TestFramework\Fixture\DbIsolation;
use Magento\Swatches\Helper\Data as SwatchHelper;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\Resolver\AggregationOptionSwatch;

/**
 * `AggregationOption.swatch_data` (D-091): a swatch attribute's options answer their swatch, anything
 * else null.
 */
#[AppArea('graphql')]
#[DbIsolation(true)]
class AggregationOptionSwatchTest extends TestCase
{
    /**
     * @param array<string, mixed> $value
     */
    private function request(array $value): BatchRequestItemInterface
    {
        return new class ($value) implements BatchRequestItemInterface {
            /** @param array<string, mixed> $value */
            public function __construct(private readonly array $value)
            {
            }

            public function getInfo(): ResolveInfo
            {
                throw new \LogicException('not used');
            }

            public function getValue(): ?array
            {
                return $this->value;
            }

            public function getArgs(): ?array
            {
                return [];
            }
        };
    }

    #[DataFixture('Magento/Swatches/_files/product_visual_swatch_attribute.php')]
    public function testASwatchAttributesOptionsAnswerTheirColourAndOthersNull(): void
    {
        $objectManager = Bootstrap::getObjectManager();
        $attribute = $objectManager->get(ProductAttributeRepositoryInterface::class)->get('visual_swatch_attribute');
        $ids = [];
        foreach ($attribute->getOptions() as $option) {
            if ($option->getValue() !== '' && $option->getValue() !== null) {
                $ids[strtolower((string) $option->getLabel())] = (string) $option->getValue();
            }
        }
        $this->assertArrayHasKey('option 1', $ids, json_encode($ids));
        $requests = [
            $this->request(['attribute_code' => 'visual_swatch_attribute', 'value' => $ids['option 1']]),
            $this->request(['attribute_code' => 'visual_swatch_attribute', 'value' => $ids['option 3']]),
            $this->request(['attribute_code' => 'price', 'value' => '10_20']),
            $this->request(['attribute_code' => 'sku', 'value' => $ids['option 1']]),
            $this->request(['value' => $ids['option 1']]),
        ];
        // A fresh swatch helper, so its memo of earlier reads cannot hide the query.
        $resolver = $objectManager->create(AggregationOptionSwatch::class, [
            'swatchHelper' => $objectManager->create(SwatchHelper::class),
        ]);
        $profiler = $objectManager->get(ResourceConnection::class)->getConnection()->getProfiler();
        $profiler->setEnabled(true);
        $profiler->clear();
        $response = $resolver->resolve(
            $this->createStub(ContextInterface::class),
            $this->createStub(Field::class),
            $requests,
        );
        $swatchQueries = 0;
        foreach ($profiler->getQueryProfiles() ?: [] as $query) {
            if (str_contains($query->getQuery(), 'eav_attribute_option_swatch')) {
                $swatchQueries++;
            }
        }
        $profiler->setEnabled(false);
        // Batched: both options' swatches in one query (D-091).
        $this->assertSame(1, $swatchQueries);
        $this->assertSame(['type' => 1, 'value' => '#555555'], $response->findResponseFor($requests[0]));
        $this->assertSame(['type' => 1, 'value' => '#ffffff'], $response->findResponseFor($requests[1]));
        $this->assertNull($response->findResponseFor($requests[2]));
        $this->assertNull($response->findResponseFor($requests[3]));
        $this->assertNull($response->findResponseFor($requests[4]));
    }
}
