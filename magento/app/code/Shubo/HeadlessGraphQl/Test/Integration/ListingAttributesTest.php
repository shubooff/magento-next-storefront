<?php
declare(strict_types=1);

namespace Shubo\HeadlessGraphQl\Test\Integration;

use Magento\Catalog\Model\Product\Action as ProductAction;
use Magento\Catalog\Test\Fixture\Product as ProductFixture;
use Magento\Catalog\Test\Fixture\SelectAttribute as SelectAttributeFixture;
use Magento\Eav\Model\Entity\Attribute\Backend\ArrayBackend;
use Magento\Framework\App\ResourceConnection;
use Magento\TestFramework\Fixture\AppArea;
use Magento\TestFramework\Fixture\Config;
use Magento\TestFramework\Fixture\DataFixture;
use Magento\TestFramework\Fixture\DataFixtureStorage;
use Magento\TestFramework\Fixture\DataFixtureStorageManager;
use Magento\TestFramework\Fixture\DbIsolation;
use Magento\TestFramework\Helper\Bootstrap;
use PHPUnit\Framework\TestCase;
use Shubo\HeadlessGraphQl\Model\ListingAttributes;

/**
 * `listing_attributes` (D-091): the configured attributes of a page of products, read with one
 * collection load, by their store labels.
 */
#[AppArea('graphql')]
#[DbIsolation(true)]
class ListingAttributesTest extends TestCase
{
    private DataFixtureStorage $fixtures;

    protected function setUp(): void
    {
        $this->fixtures = DataFixtureStorageManager::getStorage();
    }

    private function model(): ListingAttributes
    {
        return Bootstrap::getObjectManager()->get(ListingAttributes::class);
    }

    #[DataFixture(SelectAttributeFixture::class, [
        'attribute_code' => 'shubo_test_fit',
        'default_frontend_label' => 'Fit',
        'options' => [['label' => 'Slim', 'sort_order' => 0], ['label' => 'Relaxed', 'sort_order' => 1]],
    ], 'fit')]
    #[DataFixture(SelectAttributeFixture::class, [
        'attribute_code' => 'shubo_test_material',
        'default_frontend_label' => 'Material',
        'frontend_input' => 'multiselect',
        'backend_type' => 'text',
        'backend_model' => ArrayBackend::class,
        'options' => [['label' => 'Linen', 'sort_order' => 0], ['label' => 'Wool', 'sort_order' => 1]],
    ], 'material')]
    #[DataFixture(ProductFixture::class, ['sku' => 'shubo-listing-both'], 'both')]
    #[DataFixture(ProductFixture::class, ['sku' => 'shubo-listing-material'], 'material_only')]
    #[DataFixture(ProductFixture::class, ['sku' => 'shubo-listing-none'], 'none')]
    #[Config(ListingAttributes::CONFIG_PATH, 'shubo_test_material, shubo_test_fit, no_such_attribute', 'store', 'default')]
    public function testReadsTheConfiguredAttributesOfEachProductInOrder(): void
    {
        $ids = array_map(fn (string $name): int => (int) $this->fixtures->get($name)->getId(), ['both', 'material_only', 'none']);
        $option = fn (string $attribute, string $label): string
            => (string) $this->fixtures->get($attribute)->getSource()->getOptionId($label);
        $action = Bootstrap::getObjectManager()->get(ProductAction::class);
        $action->updateAttributes([$ids[0]], [
            'shubo_test_fit' => $option('fit', 'Relaxed'),
            'shubo_test_material' => $option('material', 'Linen') . ',' . $option('material', 'Wool'),
        ], 0);
        $action->updateAttributes([$ids[1]], ['shubo_test_material' => $option('material', 'Linen')], 0);
        $result = $this->model()->forProducts(1, [...$ids, 999999]);
        $this->assertSame([
            ['code' => 'shubo_test_material', 'label' => 'Material', 'value' => 'Linen, Wool'],
            ['code' => 'shubo_test_fit', 'label' => 'Fit', 'value' => 'Relaxed'],
        ], $result[$ids[0]]);
        $this->assertSame([['code' => 'shubo_test_material', 'label' => 'Material', 'value' => 'Linen']], $result[$ids[1]]);
        $this->assertSame([], $result[$ids[2]]);
        $this->assertSame([], $result[999999]);

        // Batched: a request for three products sends exactly as many queries as one for one product
        // (the collection load and one read of each attribute's options and labels, D-091).
        $this->queries($ids); // Fills Magento's own persistent caches (EAV config), as on a live store.
        $one = $this->queries([$ids[0]]);
        $this->assertGreaterThan(0, $one);
        $this->assertSame($one, $this->queries($ids));
    }

    /**
     * How many queries, of any kind, one read of these products' attributes sends, as a new request
     * would: a fresh model and fresh attribute instances, so nothing earlier is reused.
     *
     * @param list<int> $ids
     */
    private function queries(array $ids): int
    {
        $objectManager = Bootstrap::getObjectManager();
        $model = $objectManager->create(ListingAttributes::class, [
            'eavConfig' => $objectManager->create(\Magento\Eav\Model\Config::class),
        ]);
        $profiler = $objectManager->get(ResourceConnection::class)->getConnection()->getProfiler();
        $profiler->setEnabled(true);
        $profiler->clear();
        $model->forProducts(1, $ids);
        $count = count($profiler->getQueryProfiles() ?: []);
        $profiler->setEnabled(false);
        return $count;
    }

    #[DataFixture(ProductFixture::class, ['sku' => 'shubo-listing-unconfigured'], 'product')]
    #[Config(ListingAttributes::CONFIG_PATH, '', 'store', 'default')]
    public function testAnEmptyListAnswersNoAttributes(): void
    {
        $id = (int) $this->fixtures->get('product')->getId();
        $this->assertSame([$id => []], $this->model()->forProducts(1, [$id]));
    }
}
